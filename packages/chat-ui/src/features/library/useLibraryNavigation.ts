import { useCallback, useEffect, useRef, useState } from 'react';
export function useLibraryNavigation(onClose: () => void) {
  const [working, setWorkingState] = useState(false),
    [dirty, setDirtyState] = useState(false);
  const [discard, setDiscard] = useState<(() => void) | null>(null);
  const latest = useRef({ working, dirty });
  latest.current = { working, dirty };
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const setWorking = useCallback((value: boolean) => {
    latest.current.working = value;
    setWorkingState(value);
  }, []);
  const setDirty = useCallback((value: boolean) => {
    latest.current.dirty = value;
    setDirtyState(value);
  }, []);
  const navigate = useCallback((next: () => void) => {
    if (latest.current.working) return;
    if (latest.current.dirty) {
      setDiscard(() => next);
      return;
    }
    next();
  }, []);
  const close = useCallback(() => navigate(() => closeRef.current()), [navigate]);
  useEffect(() => {
    if (!dirty) return;
    const unload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    addEventListener('beforeunload', unload);
    return () => removeEventListener('beforeunload', unload);
  }, [dirty]);
  return { working, setWorking, dirty, setDirty, discard, setDiscard, close, navigate };
}
