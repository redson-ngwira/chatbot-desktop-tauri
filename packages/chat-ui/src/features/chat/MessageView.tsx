import '../skills/skills.css';
import { memo, useEffect, useState } from 'react';
import MarkdownContent from './rendering/MarkdownContent';
import ImageGallery from './presentation/ImageGallery';
import './presentation/images.css';
import VisualResponse from './presentation/VisualResponse';
import { parsePresentation } from '../../shared/lib/presentation';
import { isNativeClient } from '../../shared/lib/client';
import SourcePanel from './rendering/SourcePanel';
import ReadAloud from '../voice/ReadAloud';
import MemoryActivity from '../memory/MemoryActivity';
import FileCards from '../files/FileCards';
import SentAttachments from '../files/SentAttachments';
import { Briefcase, Check, Copy, RotateCcw, PenLine, GitBranch, History, ArrowRight } from 'lucide-react';
import type { Message } from '../../shared/types';
import ResponseActivity from './ResponseActivity';
import ResponseWork from './ResponseWork';
import ResponseDetails from './ResponseDetails';
import ResponseOptions from './ResponseOptions';
import PluginDraftCard from '../plugins/PluginDraftCard';
import GeneratedImages from './images/GeneratedImages';

function CopyButton({ text, label = 'Copy response' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <button
      className="icon-button"
      aria-label={failed ? 'Copy failed. Select text to copy.' : copied ? 'Copied' : label}
      title={failed ? 'Select text to copy' : copied ? 'Copied' : label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1800);
        } catch {
          setFailed(true);
        }
      }}
    >
      {copied ? <Check size={15} /> : <Copy size={15} />}
      {failed && <span>Copy unavailable</span>}
    </button>
  );
}
const MessageView = memo(function MessageView({
  message: m,
  last,
  busy,
  onRetry,
  onEdit,
  onFork,
  onHistory,
  onContinue,
  onWorkDraft,
  highlighted = false,
  canSpeak = false,
  conversationId,
  readOnly = false,
  workReply = false,
}: {
  message: Message;
  last: boolean;
  busy: boolean;
  onRetry?: () => void;
  onEdit?: () => void;
  onFork?: () => void;
  onHistory?: () => void;
  onContinue?: () => void;
  onWorkDraft?: () => void;
  highlighted?: boolean;
  canSpeak?: boolean;
  conversationId?: string;
  readOnly?: boolean;
  workReply?: boolean;
}) {
  useEffect(() => {
    if (!highlighted) return;
    // The renderer may mount after the parent navigation effect because it is lazy loaded.
    const frame = requestAnimationFrame(() =>
      document
        .getElementById(`message-${m.id}`)
        ?.scrollIntoView({ block: 'center', behavior: 'instant' }),
    );
    return () => cancelAnimationFrame(frame);
  }, [highlighted, m.id]);
  if (m.role === 'user')
    return (
      <article
        id={`message-${m.id}`}
        className={`message user-message ${highlighted ? 'find-highlight' : ''}`}
        aria-label="Your message"
      >
        <SentAttachments files={m.attachments || []} />
        {!!m.content && (
          <div className="user-bubble">
            <p>{m.content}</p>
          </div>
        )}
        {(m.content || onEdit) && (
          <div className="user-actions">
            {!!m.content && <CopyButton text={m.content} label="Copy prompt" />}
            {onEdit && (
              <button
                className="icon-button"
                aria-label="Edit prompt"
                title="Edit into a new branch"
                disabled={busy}
                onClick={onEdit}
              >
                <PenLine size={15} />
              </button>
            )}
          </div>
        )}
      </article>
    );
  const rich = m.status === 'complete' ? parsePresentation(m.meta?.presentation) : undefined;
  const imageFiles = (m.attachments || []).filter(
    (file) => file.id && file.mime?.startsWith('image/'),
  );
  const otherFiles = (m.attachments || []).filter((file) => !imageFiles.includes(file));
  const imageResponse =
    !!imageFiles.length ||
    !!m.meta?.imageGeneration ||
    m.meta?.mode === 'image' ||
    m.meta?.toolName === 'create_image';
  const automaticImageText =
    imageResponse && ['Your files are ready.', 'Your image is ready.'].includes(m.content.trim());
  const visualText = rich?.fallback;
  const hasGallery = rich?.blocks.some(
    (block) =>
      !!block.images?.length ||
      block.steps?.some((step) => !!step.image) ||
      block.topics?.some((topic) => !!topic.image),
  );
  const copyText =
    visualText && visualText !== m.content ? `${m.content}\n\n${visualText}` : m.content;
  const webLayout = !isNativeClient();
  const searchImages = hasGallery ? undefined : m.meta?.images;
  return (
    <article
      id={`message-${m.id}`}
      className={`message assistant-message ${highlighted ? 'find-highlight' : ''}`}
      aria-label="Redchats response"
    >
      {!!m.meta?.skills?.length && (
        <div className="message-skill-context" aria-label="Skills supplied as context">
          {m.meta.skills.map((skill) => (
            <span
              key={skill.id}
              title={`Instructions supplied from revision ${skill.revision}; this does not grant additional tools.`}
            >
              {skill.name} · v{skill.revision}
              {skill.automatic ? ' · Automatic' : ''}
              {skill.resources?.length ? ` · ${skill.resources.length} references` : ''}
            </span>
          ))}
        </div>
      )}
      {m.meta?.fallbackFrom && (
        <p className="message-route-notice">A backup model was used for this response.</p>
      )}
      {m.status === 'streaming' && !workReply && !m.meta?.liveActivity?.length && <ResponseActivity message={m} />}
      {!workReply && (
        <ResponseWork
          value={m.meta?.work ?? m.meta?.orchestration}
          live={m.status === 'streaming' ? m.meta?.liveActivity : undefined}
          responseStatus={m.status}
          durationMs={m.meta?.durationMs}
          mode={m.meta?.mode}
        />
      )}
      {webLayout && !!searchImages?.length && (
        <ImageGallery images={searchImages} layout="strip" title="Images from search" />
      )}
      <FileCards files={otherFiles} generated />
      {rich && rich.version >= 2 ? (
        <VisualResponse
          key={`${m.id}:${m.versionCount ?? 1}:${rich.state?.revision ?? 0}`}
          value={rich}
          savePath={
            conversationId
              ? `/conversations/${conversationId}/messages/${m.id}/presentation-state`
              : undefined
          }
          readOnly={readOnly || busy}
          sources={m.meta?.sources}
        />
      ) : m.content && !automaticImageText ? (
        <MarkdownContent
          content={m.content}
          streaming={m.status === 'streaming'}
          sources={m.meta?.sources}
          citations={m.meta?.citations}
          canReviewSkills={!readOnly}
          hideReferences
        />
      ) : m.status === 'streaming' || imageResponse || workReply ? null : (
        <p className="muted">
          {m.status === 'stopped'
            ? 'Response stopped.'
            : m.status === 'error'
              ? 'This reply didn’t finish.'
              : 'The model returned an empty reply.'}
        </p>
      )}
      {m.status === 'complete' && m.meta?.presentation && (!rich || rich.version < 2) && (
        <VisualResponse value={m.meta.presentation} />
      )}
      {!webLayout && !!searchImages?.length && (
        <ImageGallery images={searchImages} layout="grid" title="Images from search" />
      )}
      <GeneratedImages
        files={imageFiles}
        message={m}
        onRetry={last && !readOnly ? onRetry : undefined}
        disabled={busy}
      />
      {m.meta?.pluginDraft && (
        <PluginDraftCard value={m.meta.pluginDraft} disabled={busy || readOnly} />
      )}
      <SourcePanel sources={m.meta?.sources} summary={webLayout} />
      {m.meta?.memoryJobId && <MemoryActivity id={m.meta.memoryJobId} createdAt={m.createdAt} />}
      {m.meta?.memoryActionStatus === 'complete' && (
        <p className="memory-notice" role="status">
          {m.meta.memoryChanges ? 'Memory updated' : 'Memory cleared'}
        </p>
      )}
      {m.status !== 'streaming' && (
        <div className="message-actions">
          {copyText && !automaticImageText && <CopyButton text={copyText} />}
          {onWorkDraft && m.status !== 'error' && m.status !== 'stopped' &&
            (!!m.content.trim() || m.attachments?.some((file) => file.id)) && (
              <button type="button" className="icon-button" aria-label="Use this reply in Work"
                title="Use this reply in Work" onClick={onWorkDraft} disabled={busy}>
                <Briefcase size={15} aria-hidden />
              </button>
          )}
          {canSpeak && m.content && !automaticImageText && (
            <ReadAloud
              key={`${m.id}-${m.versionCount}`}
              id={`${m.id}:${m.versionCount ?? 1}`}
              text={m.content}
            />
          )}
          {last && onRetry && (
            <button
              className="icon-button"
              aria-label={imageResponse ? 'Regenerate image' : 'Regenerate response'}
              title={imageResponse ? 'Regenerate image' : 'Regenerate response'}
              disabled={busy}
              onClick={onRetry}
            >
              <RotateCcw size={15} />
            </button>
          )}
          {onHistory && (m.versionCount || 1) > 1 && (
            <button
              className="response-history-button"
              aria-label="View response history"
              disabled={busy}
              onClick={onHistory}
            >
              <History size={14} />
              {m.versionCount} versions
            </button>
          )}
          {!webLayout && onFork && (
            <button
              className="icon-button"
              aria-label="Branch from this response"
              title="Continue in a new conversation"
              disabled={busy}
              onClick={onFork}
            >
              <GitBranch size={15} />
            </button>
          )}
          {webLayout ? (
            <ResponseOptions message={m} onFork={onFork} busy={busy} />
          ) : (
            <ResponseDetails message={m} />
          )}
          {!workReply && m.status === 'stopped' && <span className="message-status">Stopped</span>}
          {!workReply && m.status === 'error' && <span className="message-status">Incomplete</span>}
        </div>
      )}
      {last &&
        onContinue &&
        m.content &&
        m.status !== 'streaming' &&
        (m.status !== 'complete' || m.meta?.finishReason === 'length') && (
          <button className="continue-button" disabled={busy} onClick={onContinue}>
            Continue response
            <ArrowRight size={14} />
          </button>
        )}
    </article>
  );
});
export default MessageView;
