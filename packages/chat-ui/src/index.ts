export { default as ChatApp } from './app/App';
export { configureClient } from './shared/lib/client';
export type { ClientRuntime } from './shared/lib/client';
export { default as MarkdownContent } from './features/chat/rendering/MarkdownContent';
export { default as EphemeralChat } from './features/chat/ephemeral/EphemeralChat';

export { configureMapTiles } from './shared/lib/mapConfig';
export { dispatchHostAction, subscribeHostActions, type HostAction } from './shared/lib/hostActions';
export { canPickFolder, requestFolder, onFolderRequest, publishFolderResult, type FolderResult } from './shared/lib/folderPicker';
export type { MapTileConfig } from './shared/lib/mapConfig';
