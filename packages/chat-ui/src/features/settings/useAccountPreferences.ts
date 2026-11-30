import { useCallback, useEffect, useRef, useState } from 'react';
import { accountAPI } from './api';
import type { AccountPreferences, Theme } from './types';
import { rememberModel } from '../../shared/lib/modelPreferences';
export const defaultPreferences: AccountPreferences = {
  theme: 'light',
  textSize: 'standard',
  sendWithEnter: true,
  defaultModel: '',
  responseLanguage: 'auto',
};
function valid(value: AccountPreferences): AccountPreferences {
  if (
    !['light', 'dark', 'system'].includes(value.theme) ||
    !['small', 'standard', 'large'].includes(value.textSize) ||
    typeof value.sendWithEnter !== 'boolean'
  )
    throw Error('The server returned unsupported preferences. Update the server and try again.');
  return value;
}
export function useAccountPreferences(
  userID: string | undefined,
  setTheme: (value: Theme) => void,
) {
  const [preferences, setPreferences] = useState(defaultPreferences);
  const [loading, setLoading] = useState(false);
  const [loadedFor, setLoadedFor] = useState<string | undefined>(undefined);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const owner = useRef(userID);
  owner.current = userID;
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    setPreferences(defaultPreferences);
    if (!userID) {
      setLoadedFor(undefined);
      setLoading(false);
      return;
    }
    setLoading(true);
    accountAPI
      .preferences(controller.signal)
      .then((value) => {
        if (controller.signal.aborted) return;
        const p = valid(value as AccountPreferences);
        setPreferences(p);
        setTheme(p.theme);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadedFor(userID);
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [userID, revision, setTheme]);
  useEffect(() => {
    document.documentElement.dataset.textSize = preferences.textSize;
  }, [preferences.textSize]);
  const save = useCallback(
    async (value: AccountPreferences) => {
      if (!userID) throw Error('Sign in to save account preferences.');
      const result = valid((await accountAPI.savePreferences(value)) as AccountPreferences);
      if (owner.current === userID) {
        if (result.defaultModel !== preferences.defaultModel)
          rememberModel(userID, result.defaultModel);
        setPreferences(result);
        setTheme(result.theme);
        setError('');
      }
    },
    [userID, setTheme, preferences.defaultModel],
  );
  const reload = useCallback(() => setRevision((value) => value + 1), []);
  return {
    preferences,
    loading: !!userID && (loading || loadedFor !== userID),
    error,
    save,
    reload,
  };
}
