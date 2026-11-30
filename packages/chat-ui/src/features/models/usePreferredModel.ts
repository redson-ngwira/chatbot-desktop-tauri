import { useEffect, useRef, useState } from 'react';
import { rememberModel } from '../../shared/lib/modelPreferences';
import { defaultModel } from '../../shared/lib/models';
import type { Session } from '../../shared/types';
import type { useAccountPreferences } from '../settings/useAccountPreferences';
export function usePreferredModel({
  session,
  account,
  hasConversation,
  busy,
  setModel,
  notify,
}: {
  session: Session | null;
  account: ReturnType<typeof useAccountPreferences>;
  hasConversation: boolean;
  busy: boolean;
  setModel: (id: string) => void;
  notify: (message: string) => void;
}) {
  const [savingModel, setSavingModel] = useState(false);
  const choosing = useRef(false);
  const applied = useRef<string | undefined>(undefined);
  const owner = useRef(session?.user?.id);
  owner.current = session?.user?.id;
  useEffect(() => {
    if (!session?.user) {
      applied.current = undefined;
      return;
    }
    if (account.loading || account.error || applied.current === session.user.id) return;
    applied.current = session.user.id;
    const preferred = defaultModel(session, account.preferences.defaultModel);
    if (
      !hasConversation &&
      preferred &&
      session.models.includes(preferred) &&
      session.modelCatalog?.find((entry) => entry.id === preferred)?.configured !== false
    )
      setModel(preferred);
  }, [
    session,
    account.loading,
    account.error,
    account.preferences.defaultModel,
    hasConversation,
    setModel,
  ]);
  async function chooseModel(value: string) {
    if (
      busy ||
      choosing.current ||
      !session?.models.includes(value) ||
      session.modelCatalog?.find((entry) => entry.id === value)?.configured === false
    )
      return;
    const userID = session.user?.id;
    setModel(value);
    const stored = rememberModel(userID, value);
    if (!userID) {
      if (!stored)
        notify('Model selected. Browser storage is unavailable, so it cannot be remembered.');
      return;
    }
    if (account.loading || account.error) {
      notify(
        stored
          ? 'Model remembered in this browser. Account preferences could not be synced yet.'
          : 'Model selected, but it could not be saved.',
      );
      return;
    }
    choosing.current = true;
    setSavingModel(true);
    try {
      await account.save({ ...account.preferences, defaultModel: value });
    } catch {
      if (owner.current === userID)
        notify(
          stored
            ? 'Model remembered in this browser. Account sync failed; choose it again to retry.'
            : 'Model selected, but saving failed. Choose it again to retry.',
        );
    } finally {
      choosing.current = false;
      setSavingModel(false);
    }
  }
  return { chooseModel, savingModel };
}
