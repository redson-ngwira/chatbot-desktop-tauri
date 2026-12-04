import { useEffect, useRef } from 'react';
import { defaultModel } from '../../shared/lib/models';
import type { Session } from '../../shared/types';
import type { useAccountPreferences } from '../settings/useAccountPreferences';
export function usePreferredModel({
  session,
  account,
  hasConversation,
  busy,
  setModel,
}: {
  session: Session | null;
  account: ReturnType<typeof useAccountPreferences>;
  hasConversation: boolean;
  busy: boolean;
  setModel: (id: string) => void;
}) {
  const applied = useRef<string | undefined>(undefined);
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
  function chooseModel(value: string) {
    if (
      !busy &&
      session?.models.includes(value) &&
      session.modelCatalog?.find((entry) => entry.id === value)?.configured !== false
    ) {
      setModel(value);
    }
  }
  return chooseModel;
}
