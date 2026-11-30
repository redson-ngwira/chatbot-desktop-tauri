import { useEffect, useState } from 'react';
import { api } from '../../shared/lib/api';
export function useVoiceOptions(userID?: string) {
  const [options, setOptions] = useState({ realtime: false, standard: false, dictation: false });
  useEffect(() => {
    setOptions({ realtime: false, standard: false, dictation: false });
    if (!userID) return;
    const controller = new AbortController();
    void api<typeof options>('/voice/options', { signal: controller.signal })
      .then(setOptions)
      .catch(() => {});
    return () => controller.abort();
  }, [userID]);
  return options;
}
