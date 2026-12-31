import type { Presentation } from './lib/presentation';

export const creationModeLabels = {
  chat: 'Chat',
  docx: 'Word document',
  xlsx: 'Excel workbook',
  markdown: 'Markdown document',
  pptx: 'PowerPoint presentation',
  pdf: 'PDF',
  website: 'Website ZIP',
  image: 'Create image',
} as const;
export type CreationMode = keyof typeof creationModeLabels;

export function isCreationMode(value: unknown): value is CreationMode {
  return typeof value === 'string' && Object.hasOwn(creationModeLabels, value);
}
export type User = { id: string; name: string; email: string; instructions: string };
export type ModelInfo = {
  discoveryState?: string;
  discovered?: boolean;
  providerLabel?: string;
  description?: string;
  contextWindow?: number;
  maxOutputTokens?: number;
  unavailableReason?: string;
  maxImages?: number;
  id: string;
  label: string;
  provider: string;
  vision: boolean;
  pdf: boolean;
  audio?: boolean;
  video?: boolean;
  webSearch: boolean;
  configured: boolean;
  tools?: boolean;
};
export type Session = {
  product?: { name: string; creator: string; documentation: string };
  modelCatalog?: ModelInfo[];
  user: User | null;
  configured: boolean;
  models: string[];
  registration: boolean;
  capabilities?: {
    webSearch: boolean;
    pdf: boolean;
    images: boolean;
    office?: boolean;
    fileGeneration?: boolean;
    imageGeneration?: boolean;
    transcription?: boolean;
    speech?: boolean;
  };
};
export type Conversation = {
  projectId?: string;
  archived?: boolean;
  archivedAt?: number;
  titleStatus?: string;
  titleRevision?: number;
  id: string;
  title: string;
  model: string;
  pinned: boolean;
  updatedAt: number;
};
export type Attachment = {
  id?: string;
  name: string;
  content?: string;
  mime?: string;
  size?: number;
};
export type Source = {
  url: string;
  title: string;
  snippet?: string;
  publisher?: string;
  date?: string;
};
export type Citation = { url: string; startIndex: number; endIndex: number };
export type SkillUse = {
  id: string;
  name: string;
  slug: string;
  revision: number;
  automatic?: boolean;
  resources?: string[];
};
export type ResponseWork = {
  outcome: string;
  steps?: { tool: string; status: string; durationMs: number; cached?: boolean; code?: string; language?: string }[];
};
export type MessageMeta = {
  work?: ResponseWork | null;
  orchestration?: ResponseWork;
  liveActivity?: NonNullable<ResponseWork['steps']>;
  contextTrimmed?: boolean;

  pluginDraft?: string;
  pluginIds?: string[];
  pluginsPaused?: boolean;
  imageGeneration?: ImageGeneration | null;
  searchQuery?: string;
  fallbackFrom?: string;
  routeAttempts?: number;
  images?: import('./lib/presentation').PresentationImage[];
  presentation?: Presentation;
  skills?: SkillUse[];
  memoryJobId?: string;
  memoryActionStatus?: string;
  memoryChanges?: number;
  memoryIds?: string[];
  provider?: string;
  searchProvider?: string;
  searchStatus?: string;
  toolName?: string;
  toolStatus?: string;
  citations?: Citation[];
  mode?: CreationMode;
  sources?: Source[];
  webSearch?: boolean;
  actualModel?: string;
  inputTokens?: number;
  outputTokens?: number;
  durationMs?: number;
  firstTokenMs?: number;
  finishReason?: string;
};
export type ImageGeneration = {
  state: 'generating' | 'saving' | 'complete' | 'error' | 'stopped';
  prompt?: string;
  provider?: string;
  model?: string;
  width?: number;
  height?: number;
  startedAt: number;
  durationMs?: number;
  error?: string;
};
export type Message = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  status: 'streaming' | 'complete' | 'error' | 'stopped';
  model: string;
  attachments: Attachment[] | null;
  createdAt: number;
  meta?: MessageMeta;
  versionCount?: number;
};
export type ResponseVersion = {
  attachments?: Attachment[];
  id: string;
  content: string;
  status: Message['status'];
  model: string;
  meta: MessageMeta;
  createdAt: number;
  current: boolean;
};
export type Chat = { conversation: Conversation; messages: Message[] };
export type StreamStart = {
  conversation: Conversation;
  user: Message | null;
  assistant: Message;
  contextTrimmed: boolean;
};
