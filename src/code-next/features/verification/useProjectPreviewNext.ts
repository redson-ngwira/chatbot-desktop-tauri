/**
 * Project-preview lifecycle/state hook (extracted from `BrowserPaneNext`).
 *
 * Owns all preview state and native-window work for the browser pane;
 * `BrowserPaneNext` is composition only and renders what this hook returns.
 * All native-window work goes through the code-next bridge (`openPreview` /
 * `controlPreview` / `closePreview`, backed by `code_open_preview` /
 * `code_control_preview` / `code_close_preview`); the only non-bridge import
 * is the Tauri `Channel` used for preview events, exactly as the old hook
 * passed it to `code_open_preview`.
 *
 * Behaviour carried over from the old hook/pane:
 * - URL entry: submitting while a preview is open navigates it
 *   (`{ type: 'navigate', address }`); submitting with none open creates
 *   a native preview window with a fresh id. Address edits after a
 *   `loaded` event do not get overwritten by later loaded events.
 * - Controls: back / forward / reload / focus ("Show window"), and
 *   viewport presets (phone 390 / tablet 768 / desktop 1200) sent as
 *   `{ type: 'viewport', preset }`; before anything is open, the preset
 *   is stored locally and applied to the next open.
 * - A `blocked` event keeps the preview open on its original local site
 *   and surfaces that explanation; a `closed` event (window closed
 *   natively) resets to idle. One bridge call at a time (`pending`).
 * - "Copy page details" copies title/address/viewport.
 * - Changing `scope` (account + project root key) resets all preview
 *   state and closes the native window; unmounting does the same.
 */
import { useEffect, useRef, useState } from 'react';
import { Channel } from '@tauri-apps/api/core';
import { closePreview, controlPreview, openPreview } from '../../bridge/api';
import type { PreviewAction, PreviewEvent, PreviewViewport } from '../../bridge/types';

export type PreviewStatus = 'idle' | 'loading' | 'open';

export interface PageDimensions {
  width: number;
  height: number;
}

export interface UseProjectPreviewNextOptions {
  /** Opaque project scope key; empty means no project is open. Resets the preview on change. */
  scope: string;
  accountId: string;
  /** Project root path the preview window is scoped to. */
  projectRoot: string;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function useProjectPreviewNext({ scope, accountId, projectRoot }: UseProjectPreviewNextOptions) {
  const [address, setAddress] = useState('');
  const [loadedAddress, setLoadedAddress] = useState('');
  const [title, setTitle] = useState('');
  const [viewport, setViewport] = useState<PreviewViewport>('desktop');
  const [dimensions, setDimensions] = useState<PageDimensions>();
  const [status, setStatus] = useState<PreviewStatus>('idle');
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState('');
  const [copyStatus, setCopyStatus] = useState('');

  const [previewId, setPreviewId] = useState<string | null>(null);
  const activeRef = useRef<string | null>(null);
  const pendingRef = useRef(false);
  const editedAddressRef = useRef(false);

  // Scope switch (or unmount): reset presentation state and close the
  // native preview window, exactly as the old hook cleanup did.
  useEffect(() => {
    setAddress('');
    editedAddressRef.current = false;
    setLoadedAddress('');
    setTitle('');
    setDimensions(undefined);
    setViewport('desktop');
    setStatus('idle');
    setOpening(false);
    setError('');
    setPreviewId(null);
    return () => {
      const id = activeRef.current;
      activeRef.current = null;
      pendingRef.current = false;
      if (id) void closePreview(id).catch(() => undefined);
    };
  }, [scope]);

  useEffect(() => setCopyStatus(''), [loadedAddress, title, dimensions]);

  async function control(action: PreviewAction): Promise<boolean> {
    const id = activeRef.current;
    if (!id || pendingRef.current) return false;
    setError('');
    try {
      await controlPreview(id, action);
      return activeRef.current === id;
    } catch (problem) {
      if (activeRef.current === id) setError(errorMessage(problem));
      return false;
    }
  }

  async function open() {
    const target = address.trim();
    if (!target || !scope || pendingRef.current) return;
    editedAddressRef.current = false;
    if (activeRef.current) {
      await control({ type: 'navigate', address: target });
      return;
    }

    const id = crypto.randomUUID();
    activeRef.current = id;
    setPreviewId(id);
    pendingRef.current = true;
    setOpening(true);
    setStatus('loading');
    setError('');

    const events = new Channel<PreviewEvent>((event) => {
      if (activeRef.current !== id) return;
      switch (event.type) {
        case 'loading':
          setStatus('loading');
          break;
        case 'loaded':
          setStatus('open');
          setLoadedAddress(event.address);
          if (!editedAddressRef.current) setAddress(event.address);
          break;
        case 'title':
          setTitle(event.text);
          break;
        case 'viewport':
          setDimensions({ width: event.width, height: event.height });
          break;
        case 'blocked':
          setStatus('open');
          setError(
            'This preview stays on its original local site. Close it to open another site.',
          );
          break;
        case 'closed':
          activeRef.current = null;
          setPreviewId(null);
          pendingRef.current = false;
          setOpening(false);
          setLoadedAddress('');
          setTitle('');
          setDimensions(undefined);
          setStatus('idle');
          break;
      }
    });

    try {
      await openPreview({
        request: { id, accountId, projectRoot, address: target, viewport },
        events,
      });
      // A folder or profile switch can happen while the native window opens.
      if (activeRef.current !== id) {
        await closePreview(id).catch(() => undefined);
      }
    } catch (problem) {
      if (activeRef.current === id) {
        setError(errorMessage(problem));
        activeRef.current = null;
        setPreviewId(null);
        pendingRef.current = false;
        setOpening(false);
        setStatus('idle');
      }
    } finally {
      if (activeRef.current === id) {
        pendingRef.current = false;
        setOpening(false);
      }
    }
  }

  async function close() {
    const id = activeRef.current;
    if (!id || pendingRef.current) return;
    try {
      await closePreview(id);
      if (activeRef.current === id) {
        activeRef.current = null;
        setPreviewId(null);
        setLoadedAddress('');
        setTitle('');
        setDimensions(undefined);
        setStatus('idle');
      }
      setError('');
    } catch (problem) {
      if (activeRef.current === id) setError(errorMessage(problem));
    }
  }

  async function changeViewport(preset: PreviewViewport) {
    if (!activeRef.current || (await control({ type: 'viewport', preset }))) {
      setViewport(preset);
    }
  }

  function editAddress(next: string) {
    editedAddressRef.current = true;
    setAddress(next);
  }

  async function copyPageDetails() {
    const page = [
      title,
      loadedAddress,
      dimensions ? `Viewport ${dimensions.width} × ${dimensions.height}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await navigator.clipboard.writeText(page);
      setCopyStatus('Page details copied.');
    } catch {
      setCopyStatus('Could not copy page details.');
    }
  }

  const previewOpen = status !== 'idle';

  return {
    address,
    loadedAddress,
    title,
    viewport,
    dimensions,
    status,
    opening,
    error,
    copyStatus,
    previewId,
    previewOpen,
    editAddress,
    open,
    control,
    close,
    changeViewport,
    copyPageDetails,
  };
}
