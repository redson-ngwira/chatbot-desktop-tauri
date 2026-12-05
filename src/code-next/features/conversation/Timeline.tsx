import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import StepRow from './StepRow';
import { stepDomId, type Step } from './steps';

/**
 * Scrollable conversation list with stick-to-bottom follow behaviour.
 *
 * Ported from the old CodeChat latch (48px), with no external dependencies:
 * while the reader is at (or near) the bottom, new content scrolls to the
 * bottom; once the reader scrolls up, following latches off and a
 * “Jump to latest” button appears until they return to the bottom or jump.
 * Changing `resetKey` (e.g. switching task) resumes following.
 */

// Old CodeChat follow latch distance.
const DEFAULT_FOLLOW_THRESHOLD_PX = 48;

export interface TimelineProps {
  steps: readonly Step[];
  /** Extra content after the steps, inside the scroll area (e.g. a streaming tail). */
  children?: ReactNode;
  /** Rendered instead of the default empty note when there is nothing to show. */
  emptyState?: ReactNode;
  /**
   * Custom step renderer. Each step is still wrapped in a div with
   * id `code-step-{index}` so a prompt TOC can jump to it.
   */
  renderStep?: (step: Step, index: number) => ReactNode;
  /** Distance from the bottom (px) within which following stays on. Default 48. */
  followThresholdPx?: number;
  /** Change this (e.g. to the task id) to reset following and scroll to the latest. */
  resetKey?: string | number;
  className?: string;
  ariaLabel?: string;
  /** Notified when following toggles (e.g. to show external jump-to-latest chrome). */
  onFollowChange?: (following: boolean) => void;
}

export function Timeline({
  steps,
  children,
  emptyState,
  renderStep,
  followThresholdPx,
  resetKey,
  className,
  ariaLabel = 'Conversation',
  onFollowChange,
}: TimelineProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const followRef = useRef(true);
  const [following, setFollowing] = useState(true);
  const onFollowChangeRef = useRef(onFollowChange);
  useLayoutEffect(() => {
    onFollowChangeRef.current = onFollowChange;
  }, [onFollowChange]);

  const threshold =
    typeof followThresholdPx === 'number' &&
    Number.isFinite(followThresholdPx) &&
    followThresholdPx >= 0
      ? followThresholdPx
      : DEFAULT_FOLLOW_THRESHOLD_PX;

  const updateFollow = useCallback((next: boolean) => {
    const changed = followRef.current !== next;
    followRef.current = next;
    setFollowing(next);
    if (changed) onFollowChangeRef.current?.(next);
  }, []);

  const scrollToBottom = useCallback(() => {
    const list = scrollRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, []);

  // A new conversation resumes following from the latest message.
  useLayoutEffect(() => {
    updateFollow(true);
    scrollToBottom();
  }, [resetKey, updateFollow, scrollToBottom]);

  // Follow new content only while the latch is on. Declared after the reset
  // effect so a resetKey change scrolls to the bottom in the same commit.
  useLayoutEffect(() => {
    if (followRef.current) scrollToBottom();
  }, [steps, children, resetKey, scrollToBottom]);

  const hasChildren = children !== undefined && children !== null && children !== false;
  const hasContent = steps.length > 0 || hasChildren;

  function jumpToLatest() {
    updateFollow(true);
    // Instant (not smooth) scrolling: a smooth animation would fire scroll
    // events that read as “scrolled up” and latch following back off.
    scrollToBottom();
  }

  return (
    <div className={`code-next-timeline-wrap${className ? ` ${className}` : ''}`}>
      <div
        ref={scrollRef}
        className="code-next-timeline"
        aria-label={ariaLabel}
        onScroll={(event) => {
          const list = event.currentTarget;
          updateFollow(list.scrollHeight - list.scrollTop - list.clientHeight < threshold);
        }}
      >
        {steps.map((step, index) => (
          <div key={step.key} id={stepDomId(step)} className="code-next-timeline-step">
            {renderStep ? renderStep(step, index) : <StepRow step={step} />}
          </div>
        ))}
        {children}
        {!hasContent &&
          (emptyState ?? <p className="code-next-timeline-empty">No messages yet.</p>)}
      </div>
      {!following && hasContent && (
        <button type="button" className="code-next-timeline-latest" onClick={jumpToLatest}>
          Jump to latest
        </button>
      )}
    </div>
  );
}

export default Timeline;
