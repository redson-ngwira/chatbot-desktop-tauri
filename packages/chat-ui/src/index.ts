export { default as ChatApp } from './app/App';
export { configureClient } from './shared/lib/client';
export type { ClientRuntime } from './shared/lib/client';
export { default as MarkdownContent } from './features/chat/rendering/MarkdownContent';
export { default as EphemeralChat } from './features/chat/ephemeral/EphemeralChat';
// F22 shared-renderer additions (opt-in for hosts such as Code mode):
// bounded completed-fence Mermaid, controlled preview tabs, local
// bundle-zip download, line-suggest source view, and the A-21(b)
// image gate mirror.
export {
  default as MermaidDiagram,
  MERMAID_MAX_CHARS,
  MERMAID_MAX_EDGES,
  MERMAID_MAX_LINES,
  mermaidSourceWithinBounds,
} from './features/chat/rendering/MermaidDiagram';
export {
  default as FilePreviewTabs,
  previewTabNextIndex,
  type PreviewTabFile,
} from './features/chat/details/FilePreviewTabs';
export { default as FileBundleDownload } from './features/files/FileBundleDownload';
export {
  createStoreZip,
  downloadBundleZip,
  crc32,
  normalizeZipEntryName,
  type BundleZipEntry,
} from './features/files/bundleZip';
export { default as SourceDocument, type SourceSuggestion } from './features/files/SourceDocument';
export {
  IMAGE_ALLOWLIST_RULE,
  IMAGE_PLACEHOLDER_TEXT,
  IMAGE_URL_MAX_CHARS,
  imageAllowlistVerdict,
  isAllowedImageSrc,
  safeChatImageURL,
  type ImageAllowlistKind,
} from './features/chat/rendering/InlineImage';

export { configureMapTiles } from './shared/lib/mapConfig';
export {
  dispatchHostAction,
  subscribeHostActions,
  type HostAction,
} from './shared/lib/hostActions';
export {
  canPickFolder,
  requestFolder,
  onFolderRequest,
  publishFolderResult,
  type FolderResult,
} from './shared/lib/folderPicker';
export type { MapTileConfig } from './shared/lib/mapConfig';
