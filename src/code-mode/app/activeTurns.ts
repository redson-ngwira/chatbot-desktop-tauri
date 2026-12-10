interface ActiveTurn {
  done: Promise<void>;
  hostId?: string;
  stopRequested: boolean;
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
