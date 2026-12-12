interface ActiveTurn {
  done: Promise<void>;
  hostId?: string;
  stopRequested: boolean;
}

export type LiveSessionStatus = 'running' | 'done' | 'waiting';

/**
 * Agents-Window status for one session row: a live turn wins, then a
 * pending approval ("waiting for you"), else the persisted status.
 * Persisted rows only ever say "done", so this overlay is what makes
 * every session running at once visible in the sidebar.
 */
export function liveSessionStatus(
  stored: LiveSessionStatus | undefined,
  running: boolean,
  waiting: boolean,
): LiveSessionStatus | undefined {
  if (running) return 'running';
  if (waiting) return 'waiting';
  return stored;
}

/** Track a turn across the optimistic and server session IDs. */
export function createActiveTurns() {
  const active = new Map<string, ActiveTurn>();

  function attach(turn: ActiveTurn, hostId: string): boolean {
    turn.hostId = hostId;
    active.set(hostId, turn);
    return !turn.stopRequested;
  }

  function start(sessionId: string, run: (turn: ActiveTurn) => Promise<void>): Promise<void> {
    const turn: ActiveTurn = { done: Promise.resolve(), stopRequested: false };
    active.set(sessionId, turn);
    turn.done = Promise.resolve().then(() => run(turn)).finally(() => {
      for (const id of [sessionId, turn.hostId]) {
        if (id && active.get(id) === turn) active.delete(id);
      }
    });
    return turn.done;
  }

  return { get: (sessionId: string) => active.get(sessionId), attach, start };
}
