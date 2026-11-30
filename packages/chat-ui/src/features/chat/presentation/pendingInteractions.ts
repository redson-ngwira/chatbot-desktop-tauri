const writers = new Set<() => Promise<boolean>>();
export function registerInteractionWriter(writer: () => Promise<boolean>): () => void {
  writers.add(writer);
  return () => {
    writers.delete(writer);
  };
}
// The composer waits for pending interactions so follow-up context sees them.
export async function flushPendingInteractions(): Promise<boolean> {
  const outcomes = await Promise.allSettled([...writers].map((writer) => writer()));
  return outcomes.every((outcome) => outcome.status === 'fulfilled' && outcome.value);
}
