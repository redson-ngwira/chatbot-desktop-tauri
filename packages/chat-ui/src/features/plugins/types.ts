export type CredentialField = {
  name: string;
  displayName: string;
  required: boolean;
};
export type PluginSkill = { name: string; description: string; instructions: string };
export type PluginConnector = {
  endpoint: string;
  toolkit?: string;
  auth: 'none' | 'bearer' | 'oauth';
  clientId?: string;
  authorizationUrl?: string;
  tokenUrl?: string;
  scopes?: string[];
};
export type PluginManifest = {
  publisher?: string;
  websiteUrl?: string;
  privacyUrl?: string;
  iconUrl?: string;
  version: 1;
  slug: string;
  name: string;
  description: string;
  category: string;
  instructions: string;
  skills: PluginSkill[];
  connector?: PluginConnector;
};
export type RemoteTool = {
  name: string;
  description: string;
  schema: Record<string, unknown>;
  readOnly: boolean;
  enabled: boolean;
  autoRead: boolean;
};
export type PluginConnection = {
  pluginId: string;
  status: string;
  tools: RemoteTool[];
  revision: number;
  updatedAt: number;
  error?: string;
};
export type Plugin = {
  id: string;
  manifest: PluginManifest;
  published?: boolean;
  enabled: boolean;
  automatic: boolean;
  revision: number;
  createdAt: number;
  connection?: PluginConnection;
};
export type PluginDirectory = {
  connectionSetup?: Record<string, string>;
  catalog: PluginManifest[];
  catalogProvider?: string;
  websiteOrigin?: string;
  catalogError?: string;
  installed: Plugin[];
  credentialsReady: boolean;
  preferences?: { readPolicy: 'ask' | 'tool' | 'read'; revision: number };
};
export type PluginAction = {
  id: string;
  pluginId: string;
  pluginName: string;
  conversationId: string;
  workRunId?: string;
  tool: string;
  arguments: Record<string, unknown>;
  result?: string;
  status: string;
  createdAt: number;
  expiresAt: number;
};
