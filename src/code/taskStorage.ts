import type { TaskHistory } from './taskHistory';

const DATABASE = 'redchats-desktop-code';
const STORE = 'histories';

let connection: Promise<IDBDatabase> | undefined;
const pendingWrites = new Map<string, { history: TaskHistory; completion: Promise<void> }>();

function database(): Promise<IDBDatabase> {
  if (connection) return connection;
  connection = new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        connection = undefined;
      };
      db.onclose = () => { connection = undefined; };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  });
  void connection.catch(() => { connection = undefined; });
  return connection;
}

async function transaction<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
  durability: IDBTransactionDurability = 'default',
): Promise<T> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode, { durability });
    const request = run(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error ?? request.error ?? new Error('Could not access coding task storage.'));
  });
}

export async function readTaskHistory(scope: string): Promise<unknown> {
  let pending = pendingWrites.get(scope);
  while (pending) {
    // Prefer the latest in-memory snapshot when a disk write failed. When
    // reopening this folder the workspace will try saving it again.
    await pending.completion.catch(() => undefined);
    const latest = pendingWrites.get(scope);
    if (latest === pending) return pending.history;
    pending = latest;
  }
  return transaction('readonly', (store) => store.get(scope));
}

export function saveTaskHistory(scope: string, history: TaskHistory, durable = false): Promise<void> {
  const earlier = pendingWrites.get(scope)?.completion;
  const completion = (earlier?.catch(() => undefined) ?? Promise.resolve()).then(async () => {
    // An updated snapshot supersedes a queued write that hasn't started.
    if (!durable && pendingWrites.get(scope)?.completion !== completion) return;
    await transaction('readwrite', (store) => store.put(history, scope), durable ? 'strict' : 'default');
    if (pendingWrites.get(scope)?.completion === completion) pendingWrites.delete(scope);
  });
  pendingWrites.set(scope, { history, completion });
  return completion;
}
