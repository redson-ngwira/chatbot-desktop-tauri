import { useLayoutEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type { ExecutionCapabilities } from '../executionCapabilities';
import { FolderOpen, Play } from 'lucide-react';
import { MarkdownContent } from '@workspace/chat-ui';
import ApprovalCard from './ApprovalCard';
import ChatMessage from './ChatMessage';
import ToolActivity from './ToolActivity';
import type { TaskStep } from '../taskActivity';
import Composer from './Composer';
import FileFinder from './FileFinder';
import ContextCheckpointPanel from './ContextCheckpointPanel';
import ProjectContextPanel from './ProjectContextPanel';
import RecoveredApproval from './RecoveredApproval';
import QueuedFollowUp from './QueuedFollowUp';
import type { useProjectInstructions } from '../hooks/useProjectInstructions';
import type { useCodeSession } from '../hooks/useCodeSession';

type Session = ReturnType<typeof useCodeSession>;

interface Props {
  project: string;
  openingFolder: boolean;
  onOpenFolder: () => void;
  branch: string;
  session: Session;
  folderReady: boolean;
  supportsContext: boolean;
  execution: ExecutionCapabilities;
  directory: string;
  instructions: ReturnType<typeof useProjectInstructions>;
  onOpenFile: (path: string) => void;
  steps: TaskStep[];
  pendingChanges: number;
  onReview: () => void;
}

export default function CodeChat({
  project,
  openingFolder,
  onOpenFolder,
  branch,
  session,
  folderReady,
  supportsContext,
  execution,
  directory,
  instructions,
  onOpenFile,
  steps,
  pendingChanges,
  onReview,
}: Props) {
  const title =
    session.messages.find((turn) => turn.role === 'user')?.content.slice(0, 42) ||
    'New coding task';
  const empty = session.messages.length === 0;
  const [finding, setFinding] = useState<string>();
  const [contextError, setContextError] = useState('');
  const attachScope = `${project}:${session.taskId ?? ''}`;
  const currentAttachment = useRef(attachScope);
  useLayoutEffect(() => { currentAttachment.current = attachScope; }, [attachScope]);
  const canAttach = folderReady && supportsContext && !session.busy && session.contextPaths.length < 4;

  async function attachFile(path: string) {
    setFinding(undefined);
    try {
      await invoke<string>('code_read_document', { path });
      if (currentAttachment.current === attachScope) session.attachFile(path);
    } catch (problem) {
      if (currentAttachment.current === attachScope) setContextError(String(problem));
    }
  }

  const scroll = useRef<HTMLDivElement>(null);
  const follow = useRef(true);

  useLayoutEffect(() => {
    follow.current = true;
  }, [session.taskId]);

  useLayoutEffect(() => {
    const list = scroll.current;
    if (list && follow.current) list.scrollTop = list.scrollHeight;
  }, [session.taskId, session.messages, session.streamingText, session.approvals, session.recovered?.call.id]);

  return (
    <section className="code-chat">
      <header className="code-chat-head">
        <strong>{title}</strong>
        {(session.approvals.length > 0 || session.recovered) && <span className="code-awaiting">Awaiting approval</span>}
      </header>
      <div
        className="code-chat-scroll"
        ref={scroll}
        onScroll={(event) => {
          const list = event.currentTarget;
          follow.current = list.scrollHeight - list.scrollTop - list.clientHeight < 48;
        }}
      >
        {empty ? (
          <div className="code-empty-state">
            <h2>{project ? `What should we build in ${project}?` : 'Open a project folder'}</h2>
            {!project && (
              <>
                <p>Choose the folder you want Code to read and work in.</p>
                <button className="code-open-project" type="button" onClick={onOpenFolder} disabled={openingFolder}>
                  <FolderOpen size={16} aria-hidden /> {openingFolder ? 'Opening folder…' : 'Open folder'}
                </button>
              </>
            )}
          </div>
        ) : (
          steps.map(({ message, index, actions }) => (
            <div key={`${message.role}-${index}`}>
              <ChatMessage turn={message} />
              {actions.length > 0 && <ToolActivity actions={actions} live={session.liveTool}
                restoredId={session.recovered?.call.id} onOpenFile={onOpenFile} />}
            </div>
          ))
        )}
        {session.streamingText && (
          <article className="code-message code-message-assistant" aria-label="Streaming response">
            <strong>Redchats</strong>
            <MarkdownContent content={session.streamingText} showSourceDetails={false} streaming />
          </article>
        )}
        {session.approvals[0] && (
          <ApprovalCard
            key={session.approvals[0].call.id}
            request={session.approvals[0]}
            onSubmit={session.respond}
          />
        )}
        {session.recovered && (
          <RecoveredApproval key={session.recovered.call.id} call={session.recovered.call}
            projectReady={folderReady} modelReady={session.modelReady}
            onApprove={session.approveRecovered} onDiscard={session.dismissRecovered} />
        )}
      </div>
      {session.activity && (
        <p className="code-task-status" role="status">
          {session.activity}
        </p>
      )}
      {session.checkpoint ? (
        <ContextCheckpointPanel checkpoint={session.checkpoint} />
      ) : session.compacted && (
        <p className="code-task-status">Large excerpts were shortened for this model request.</p>
      )}
      {session.storageError && (
        <p className="code-task-storage-error" role="alert">
          {session.storageError}
        </p>
      )}
      {pendingChanges > 0 && (
        <button type="button" className="code-review-link" onClick={onReview}>
          Review {pendingChanges} {pendingChanges === 1 ? 'proposed file' : 'proposed files'}
        </button>
      )}
      {session.plan && !session.plan.approved && (
        <div className="code-plan-approval">
          <details><summary>Proposed implementation plan</summary>
            <MarkdownContent content={session.plan.text} showSourceDetails={false} />
          </details>
          <button type="button" disabled={!folderReady || !session.modelReady || session.busy || !!session.recovered || !!session.queuedPrompt}
            onClick={() => session.approvePlan(directory)}>Approve and build</button>
        </div>
      )}
      {session.queuedPrompt && (
        <QueuedFollowUp prompt={session.queuedPrompt} running={session.busy}
          onRemove={() => void session.removeFollowUp()} />
      )}
      {session.canContinue && !session.busy && !session.recovered && (
        <button
          className="code-resume-task"
          type="button"
          disabled={!folderReady || !session.modelReady}
          onClick={() => void session.send(directory, true)}
        >
          <Play size={13} aria-hidden /> Continue task
        </button>
      )}
      {contextError && <p className="code-task-storage-error" role="alert">{contextError}</p>}
      {finding === attachScope && canAttach && <FileFinder title="Add a project file to the task"
        excluded={session.contextPaths} close={() => setFinding(undefined)} open={(path) => void attachFile(path)} />}
      {project && <Composer
        project={project}
        branch={branch}
        model={session.model}
        models={session.models}
        modelReady={session.modelReady}
        inputTokens={session.inputTokens}
        mode={session.mode}
        onMode={session.setMode}
        draft={session.draft}
        busy={session.busy}
        approvalPending={!!session.recovered}
        hasQueuedFollowUp={!!session.queuedPrompt}
        onQueue={() => void session.queueFollowUp()}
        folderReady={folderReady}
        onStop={session.stop}
        permissions={session.permissions}
        canRunChecks={execution.workspaceCommands || execution.checks.length + execution.commands.length > 0}
        canAttach={canAttach}
        onAddContext={() => { setContextError(''); setFinding(attachScope); }}
        context={folderReady && <ProjectContextPanel directory={directory} instructions={instructions}
          enabled={session.includeInstructions} available={supportsContext} paths={session.contextPaths} busy={session.busy}
          onToggle={session.setIncludeInstructions} onRemove={session.removeFile} onOpen={onOpenFile} />}
        onPermissions={session.setPermissions}
        onDraft={session.setDraft}
        onModel={session.setModel}
        onSend={() => void session.send(directory)}
      />}
    </section>
  );
}
