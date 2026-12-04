import { useCallback, useEffect, useRef, useState } from 'react';
import {
  isLibraryPath,
  libraryURL,
  readLibraryLocation,
  type LibraryLocation,
} from '../../features/library/location';
import { chatPath } from '../../shared/lib/chatLocation';
import type { Kind } from '../../features/library/types';
export type NavigationGuard = (next: () => void) => void;
const isSchedulesPath = (path: string) => path === '/work/schedules';
const isAppsPath = (path: string) => path === '/apps' || path === '/plugins';
export function useWorkspaceRoute() {
  const [schedules, setSchedules] = useState(() =>
    isSchedulesPath(location.pathname) ? location.search : null,
  );
  const [pluginsActive, setPluginsActive] = useState(() => isAppsPath(location.pathname));
  const [pluginsVisited, setPluginsVisited] = useState(pluginsActive);
  const [active, setActive] = useState(() => isLibraryPath(location.pathname));
  const [library, setLibrary] = useState(() => readLibraryLocation(new URL(location.href)));
  const [visited, setVisited] = useState(active);
  const guard = useRef<NavigationGuard | null>(null);
  const current = useRef(location.pathname + location.search + location.hash);
  const returnTo = useRef('/');
  const latestLibrary = useRef(library);
  latestLibrary.current = library;
  const commit = useCallback((href: string, replace = false) => {
    if (replace) history.replaceState(history.state, '', href);
    else history.pushState(history.state, '', href);
    current.current = location.pathname + location.search + location.hash;
    setSchedules(isSchedulesPath(location.pathname) ? location.search : null);
    const inLibrary = isLibraryPath(location.pathname);
    setActive(inLibrary);
    const inPlugins = isAppsPath(location.pathname);
    setPluginsActive(inPlugins);
    if (inPlugins) setPluginsVisited(true);
    if (inLibrary) {
      setVisited(true);
      const nextLibrary = readLibraryLocation(new URL(location.href));
      latestLibrary.current = nextLibrary;
      setLibrary(nextLibrary);
    }
    document.title = inLibrary
      ? 'Library · Redchats'
      : inPlugins
        ? 'Apps · Redchats'
        : isSchedulesPath(location.pathname)
          ? 'Scheduled tasks · Redchats'
          : 'Redchats — Talk it through';
  }, []);
  const registerGuard = useCallback((value: NavigationGuard | null) => {
    guard.current = value;
  }, []);
  const navigate = useCallback((next: () => void) => {
    if (isLibraryPath(location.pathname) && guard.current) guard.current(next);
    else next();
  }, []);
  const leave = useCallback(() => {
    if (
      isLibraryPath(location.pathname) ||
      isAppsPath(location.pathname) ||
      isSchedulesPath(location.pathname)
    )
      commit(returnTo.current);
  }, [commit]);
  const openLibrary = useCallback(
    (kind: Kind = 'all') => {
      if (
        !isLibraryPath(location.pathname) &&
        !isAppsPath(location.pathname) &&
        !isSchedulesPath(location.pathname)
      )
        returnTo.current = location.pathname + location.search + location.hash;
      commit(
        libraryURL({
          ...latestLibrary.current,
          fileId: null,
          section: 'files',
          filters: { ...latestLibrary.current.filters, kind, folderId: undefined },
        }),
      );
    },
    [commit],
  );
  const openFile = useCallback(
    (fileId: string | null) => {
      if (!fileId && history.state?.redchatsLibraryPreview) {
        history.back();
        return;
      }
      const fromCollection = !latestLibrary.current.fileId && !!fileId;
      const returnToCollection = fromCollection || !!history.state?.redchatsLibraryPreview;
      commit(libraryURL({ ...latestLibrary.current, fileId }), !fromCollection);
      history.replaceState(
        { ...history.state, redchatsLibraryPreview: !!fileId && returnToCollection },
        '',
        location.href,
      );
    },
    [commit],
  );
  const update = useCallback(
    (updateLocation: (current: LibraryLocation) => LibraryLocation, replace = true) => {
      if (!isLibraryPath(location.pathname)) return;
      const href = libraryURL(updateLocation(latestLibrary.current));
      if (href !== location.pathname + location.search) commit(href, replace);
    },
    [commit],
  );
  useEffect(() => {
    const pop = () => {
      const destination = location.pathname + location.search + location.hash;
      if (isLibraryPath(current.current.split('?')[0].split('#')[0]) && guard.current) {
        history.replaceState(history.state, '', current.current);
        guard.current(() => {
          commit(destination, true);
          if (
            !isLibraryPath(location.pathname) &&
            !isAppsPath(location.pathname) &&
            !isSchedulesPath(location.pathname)
          )
            dispatchEvent(new Event('workspace:chat-route'));
        });
      } else {
        current.current = destination;
        setSchedules(isSchedulesPath(location.pathname) ? location.search : null);
        const value = isLibraryPath(location.pathname);
        setActive(value);
        const inPlugins = isAppsPath(location.pathname);
        setPluginsActive(inPlugins);
        if (inPlugins) setPluginsVisited(true);
        if (value) {
          setVisited(true);
          setLibrary(readLibraryLocation(new URL(location.href)));
        }
        document.title = value
          ? 'Library · Redchats'
          : inPlugins
            ? 'Apps · Redchats'
            : isSchedulesPath(location.pathname)
              ? 'Scheduled tasks · Redchats'
              : 'Redchats — Talk it through';
        if (!value && !inPlugins && !isSchedulesPath(location.pathname))
          dispatchEvent(new Event('workspace:chat-route'));
      }
    };
    addEventListener('popstate', pop);
    return () => removeEventListener('popstate', pop);
  }, [commit]);
  const rememberConversation = useCallback((id?: string) => {
    if ((isLibraryPath(location.pathname) || isAppsPath(location.pathname)) && id)
      returnTo.current = chatPath(id);
  }, []);
  const reset = useCallback(() => {
    returnTo.current = '/';
    const value = readLibraryLocation(new URL('/library', location.origin));
    latestLibrary.current = value;
    setLibrary(value);
    if (isLibraryPath(location.pathname)) commit(libraryURL(value), true);
    else if (isSchedulesPath(location.pathname)) commit('/', true);
  }, [commit]);
  const openPlugins = useCallback(() => {
    if (
      !isLibraryPath(location.pathname) &&
      !isAppsPath(location.pathname) &&
      !isSchedulesPath(location.pathname)
    )
      returnTo.current = location.pathname + location.search + location.hash;
    commit('/apps');
  }, [commit]);
  const openSchedules = useCallback(
    (search?: string) => {
      if (
        !isLibraryPath(location.pathname) &&
        !isAppsPath(location.pathname) &&
        !isSchedulesPath(location.pathname)
      )
        returnTo.current = location.pathname + location.search + location.hash;
      commit('/work/schedules' + (search ? '?' + search : ''));
    },
    [commit],
  );
  return {
    schedules,
    openSchedules,
    pluginsActive,
    pluginsVisited,
    openPlugins,
    reset,
    rememberConversation,
    active,
    library,
    visited,
    navigate,
    leave,
    openLibrary,
    openFile,
    update,
    registerGuard,
  };
}
