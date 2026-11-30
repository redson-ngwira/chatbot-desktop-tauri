// A user click may send plain text only. No model-defined action or URL is executed.
export const FOLLOW_UP_EVENT = 'chat:presentation-follow-up';
export interface FollowUpDetail {
  conversationId: string;
  content: string;
}
export function requestFollowUp(detail: FollowUpDetail): boolean {
  const event = new CustomEvent<FollowUpDetail>(FOLLOW_UP_EVENT, { detail, cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}
