import { invoke } from '@tauri-apps/api/core';
import { useEffect, useState } from 'react';
import { resolvePreviewScope } from './browserPreview.ts';

interface ElementPick {
  tag: string; role: string; text: string; selector?: string;
  rect?: { left: number; top: number; width: number; height: number };
  via?: string;
}

/** Short selector label for chips: `button #btnTick` when an id exists. */
export function pickLabel(pick: ElementPick): string {
  const id = /#([A-Za-z0-9_-]+)/.exec(pick.selector ?? '')?.[1];
  return id ? `${pick.tag} #${id}` : pick.tag;
}

export function useLiveAnnotation(active: boolean, url: string | null) {
  const [pick, setPick] = useState<ElementPick | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setPick(null);
    setError(null);
    if (!active || !url) return;
    const token = crypto.randomUUID();
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const scope = resolvePreviewScope();
    const request = async (enabled: boolean) => invoke<ElementPick | null>('code_preview_annotation', {
      ...await scope, url, active: enabled, token,
    });
    const poll = async () => {
      try {
        const next = await request(true);
        if (disposed) {
          await request(false).catch(() => undefined);
          return;
        }
        if (next) setPick(next);
        timer = setTimeout(() => void poll(), 300);
      } catch (reason) {
        if (!disposed) setError(String(reason));
      }
    };
    void poll();
    return () => {
      disposed = true;
      clearTimeout(timer);
      void request(false).catch(() => undefined);
    };
  }, [active, url]);
  return { pick, error, clear: () => setPick(null) };
}
