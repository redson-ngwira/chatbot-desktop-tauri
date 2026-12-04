import { parsePresentation } from '../lib/presentation';
import { parseImageGeneration } from '../lib/imageGeneration';
import { execute } from './client';
import { hasServerFeature } from '../lib/client';
import {
  SkillsDocument,
  SkillPackageDocument,
  SkillDocument,
  SkillTemplatesDocument,
  SaveSkillDocument,
  DeleteSkillDocument,
  PreviewSkillImportDocument,
  ProjectsDocument,
  ProjectDocument,
  ProjectConversationsDocument,
  SaveProjectDocument,
  DeleteProjectDocument,
  SetProjectFileDocument,
  AssignConversationProjectDocument,
  ConversationHistoryStatsDocument,
  ManageConversationHistoryDocument,
  SearchConversationsDocument,
  RecordConversationOpenedDocument,
  MemoryJobDocument,
  SetAutomaticMemoryDocument,
  MemoryStateDocument,
  SetMemoryEnabledDocument,
  SaveMemoryDocument,
  DeleteMemoryDocument,
  ClearMemoryDocument,
  SessionDocument,
  ConversationsDocument,
  ConversationTitlesDocument,
  AccountPreferencesDocument,
  SaveAccountPreferencesDocument,
  AccountStatsDocument,
  ConversationDocument,
  FilesDocument,
  ResponseVersionsDocument,
  CreateConversationDocument,
  UpdateConversationDocument,
  DeleteConversationDocument,
  UpdateProfileDocument,
  DeleteFileDocument,
  ForkConversationDocument,
  RestoreResponseDocument,
} from './generated';
import type { MessageFieldsFragment, MetaFieldsFragment } from './generated';
import type { Chat, Message, MessageMeta, ResponseVersion } from '../types';
import { isCreationMode } from '../types';
import { APIError } from '../lib/api';

function status(value: string): Message['status'] {
  if (value === 'streaming' || value === 'complete' || value === 'error' || value === 'stopped')
    return value;
  throw new APIError('The server returned an unsupported response status.', 502);
}
function metadata(value: MetaFieldsFragment): MessageMeta {
  const mode = isCreationMode(value.mode) ? value.mode : undefined;
  return {
    ...value,
    imageGeneration: parseImageGeneration(value.imageGeneration),
    mode,
    presentation:
      value.presentation?.version === 1 ||
      value.presentation?.version === 2 ||
      value.presentation?.version === 3
        ? parsePresentation(value.presentation.data)
        : undefined,
  };
}
function message(value: MessageFieldsFragment): Message {
  if (value.role !== 'user' && value.role !== 'assistant')
    throw new APIError('The server returned an unsupported message role.', 502);
  return { ...value, role: value.role, status: status(value.status), meta: metadata(value.meta) };
}
function chat(value: {
  conversation: Chat['conversation'];
  messages: MessageFieldsFragment[];
}): Chat {
  return { conversation: value.conversation, messages: value.messages.map(message) };
}
export const workspace = {
  async skills(signal?: AbortSignal) {
    return (await execute({ document: SkillsDocument, signal })).skills;
  },
  async skill(id: string, signal?: AbortSignal) {
    return (await execute({ document: SkillDocument, variables: { id }, signal })).skill;
  },
  async skillTemplates(signal?: AbortSignal) {
    return (await execute({ document: SkillTemplatesDocument, signal })).skillTemplates;
  },
  async skillPackage(id: string, revision: number) {
    return (await execute({ document: SkillPackageDocument, variables: { id, revision } }))
      .skillPackage;
  },
  async saveSkill(input: import('./generated').SkillInput) {
    return (await execute({ document: SaveSkillDocument, variables: { input } })).saveSkill;
  },
  async deleteSkill(id: string, revision: number) {
    return (await execute({ document: DeleteSkillDocument, variables: { id, revision } }))
      .deleteSkill;
  },
  async previewSkillImport(filename: string, data: string, signal?: AbortSignal) {
    return (
      await execute({ document: PreviewSkillImportDocument, variables: { filename, data }, signal })
    ).previewSkillImport;
  },

  async projects(signal?: AbortSignal) {
    return (await execute({ document: ProjectsDocument, signal })).projects;
  },
  async project(id: string, signal?: AbortSignal) {
    return (await execute({ document: ProjectDocument, variables: { id }, signal })).project;
  },
  async projectConversations(id: string, search = '', offset = 0, signal?: AbortSignal) {
    return (
      await execute({
        document: ProjectConversationsDocument,
        variables: { id, search, offset, limit: 30 },
        signal,
      })
    ).projectConversations;
  },
  async saveProject(input: import('./generated').ProjectInput) {
    return (await execute({ document: SaveProjectDocument, variables: { input } })).saveProject;
  },
  async deleteProject(id: string, confirmation: string) {
    return (await execute({ document: DeleteProjectDocument, variables: { id, confirmation } }))
      .deleteProject;
  },
  async projectFile(projectId: string, fileId: string, linked: boolean) {
    return (
      await execute({ document: SetProjectFileDocument, variables: { projectId, fileId, linked } })
    ).setProjectFile;
  },
  async assignProject(id: string, projectId?: string) {
    return (
      await execute({
        document: AssignConversationProjectDocument,
        variables: { id, projectId: projectId || null },
      })
    ).assignConversationProject;
  },
  async historyStats(signal?: AbortSignal) {
    return (await execute({ document: ConversationHistoryStatsDocument, signal }))
      .conversationHistoryStats;
  },
  async manageHistory(input: import('./generated').ConversationHistoryInput) {
    return (await execute({ document: ManageConversationHistoryDocument, variables: { input } }))
      .manageConversationHistory;
  },
  async searchConversations(
    text = '',
    pinned = false,
    offset = 0,
    signal?: AbortSignal,
    scope = 'active',
  ) {
    return (
      await execute({
        document: SearchConversationsDocument,
        variables: { text, pinned, limit: 30, offset, scope },
        signal,
      })
    ).searchConversations;
  },
  async recordOpened(id: string) {
    return (await execute({ document: RecordConversationOpenedDocument, variables: { id } }))
      .recordConversationOpened;
  },
  async accountPreferences(signal?: AbortSignal) {
    return (await execute({ document: AccountPreferencesDocument, signal })).accountPreferences;
  },
  async saveAccountPreferences(input: import('./generated').AccountPreferencesInput) {
    return (await execute({ document: SaveAccountPreferencesDocument, variables: { input } }))
      .saveAccountPreferences;
  },
  async accountStats(signal?: AbortSignal) {
    return (await execute({ document: AccountStatsDocument, signal })).accountStats;
  },
  async memoryJob(id: string, signal?: AbortSignal) {
    return (await execute({ document: MemoryJobDocument, variables: { id }, signal })).memoryJob;
  },
  async setAutomaticMemory(automatic: boolean) {
    return (await execute({ document: SetAutomaticMemoryDocument, variables: { automatic } }))
      .setAutomaticMemory;
  },
  async memory(signal?: AbortSignal) {
    return (await execute({ document: MemoryStateDocument, signal })).memory;
  },
  async setMemoryEnabled(enabled: boolean) {
    return (await execute({ document: SetMemoryEnabledDocument, variables: { enabled } }))
      .setMemoryEnabled;
  },
  async saveMemory(content: string, category: string, id?: string, sourceMessageId?: string) {
    return (
      await execute({
        document: SaveMemoryDocument,
        variables: { content, category, id, sourceMessageId },
      })
    ).saveMemory;
  },
  async deleteMemory(id: string) {
    return (await execute({ document: DeleteMemoryDocument, variables: { id } })).deleteMemory;
  },
  async clearMemory() {
    return (await execute({ document: ClearMemoryDocument })).clearMemory;
  },
  async session(signal?: AbortSignal, waitForCatalog = true) {
    const negotiated = hasServerFeature('model-catalog');
    const discoveryNegotiated = hasServerFeature('model-discovery');
    const result = (await execute({ document: SessionDocument, signal })).session;
    // The first response advertises API support. Fetch the additive fields once
    // after that handshake, so initial page loads also receive provider labels.
    if (waitForCatalog && (
      (!negotiated && hasServerFeature('model-catalog')) ||
      (!discoveryNegotiated && hasServerFeature('model-discovery'))
    )) {
      return (await execute({ document: SessionDocument, signal })).session;
    }
    return result;
  },
  async conversationTitles(ids: string[], signal?: AbortSignal) {
    return (await execute({ document: ConversationTitlesDocument, variables: { ids }, signal }))
      .conversationTitles;
  },
  async conversations(search = '', limit = 50, offset = 0, signal?: AbortSignal) {
    return (
      await execute({
        document: ConversationsDocument,
        variables: { search, limit, offset },
        signal,
      })
    ).conversations;
  },
  async conversation(id: string, signal?: AbortSignal) {
    return chat(
      (await execute({ document: ConversationDocument, variables: { id }, signal })).conversation,
    );
  },
  async create(model: string, signal?: AbortSignal, projectId?: string) {
    return (
      await execute({
        document: CreateConversationDocument,
        variables: { model, projectId: projectId || null },
        signal,
      })
    ).createConversation;
  },
  async update(id: string, values: { title?: string; pinned?: boolean }) {
    return (await execute({ document: UpdateConversationDocument, variables: { id, ...values } }))
      .updateConversation;
  },
  async remove(id: string) {
    return (await execute({ document: DeleteConversationDocument, variables: { id } }))
      .deleteConversation;
  },
  async profile(name: string, instructions: string) {
    return (await execute({ document: UpdateProfileDocument, variables: { name, instructions } }))
      .updateProfile;
  },
  async files(signal?: AbortSignal) {
    return (await execute({ document: FilesDocument, signal })).files;
  },
  async deleteFile(id: string) {
    return (await execute({ document: DeleteFileDocument, variables: { id } })).deleteFile;
  },
  async versions(
    conversationId: string,
    messageId: string,
    signal?: AbortSignal,
  ): Promise<ResponseVersion[]> {
    const data = await execute({
      document: ResponseVersionsDocument,
      variables: { conversationId, messageId },
      signal,
    });
    return data.responseVersions.map((value) => ({
      ...value,
      status: status(value.status),
      meta: metadata(value.meta),
    }));
  },
  async fork(id: string, messageId: string, content?: string) {
    return chat(
      (
        await execute({
          document: ForkConversationDocument,
          variables: { id, messageId, ...(content !== undefined ? { content } : {}) },
        })
      ).forkConversation,
    );
  },
  async restore(conversationId: string, messageId: string, versionId: string) {
    return message(
      (
        await execute({
          document: RestoreResponseDocument,
          variables: { conversationId, messageId, versionId },
        })
      ).restoreResponse,
    );
  },
};
