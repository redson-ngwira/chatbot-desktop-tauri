import { useEffect, useRef, useState } from 'react';
import { devPreviewStatus, onDevPreviewReady, stopDevPreview, type DevPreview } from '../bridge/ports/devPreview.ts';
import { isTauriEnvironment } from './tauriEnv.ts';
import { AUTO_OPEN_DEV_PREVIEW } from '../settings/page/preferences.ts';
import { browserSettingStorage, readSetting } from '../settings/page/storedSetting.ts';

export function useDevPreview(sessionId: string | null, show: (preview: DevPreview) => void) {
  const [preview, setPreview] = useState<DevPreview>();
  const showRef = useRef(show);
  showRef.current = show;
  useEffect(() => {
    if (!sessionId || !isTauriEnvironment()) return;
    let active = true;
    let sequence = 0;
    const refresh = () => {
      const current = ++sequence;
      void devPreviewStatus(sessionId).then((status) => {
        if (active && current === sequence) {
          setPreview((previous) => previous?.id === status?.id ? previous : status ?? undefined);
        }
      }).catch(() => undefined);
    };
    const listener = onDevPreviewReady((ready) => {
      if (!active || ready.sessionId !== sessionId) return;
      sequence += 1;
      setPreview(ready);
      if (readSetting(browserSettingStorage(), AUTO_OPEN_DEV_PREVIEW, true)) showRef.current(ready);
    });
    void listener.then(() => { if (active) refresh(); }).catch(() => undefined);
    const timer = window.setInterval(refresh, 2500);
    return () => {
      active = false;
      window.clearInterval(timer);
      void listener.then((unlisten) => unlisten()).catch(() => undefined);
    };
  }, [sessionId]);
  return {
    preview: preview?.sessionId === sessionId ? preview : undefined,
    stop: async (target: DevPreview) => {
      await stopDevPreview(target);
      setPreview((value) => value?.id === target.id ? undefined : value);
    },
  };
}
