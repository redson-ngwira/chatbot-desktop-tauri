// Generated from the committed schema and operations. Do not edit.
/** Internal type. DO NOT USE DIRECTLY. */
type Exact<T extends { [key: string]: unknown }> = { [K in keyof T]: T[K] };
/** Internal type. DO NOT USE DIRECTLY. */
export type Incremental<T> =
  T | { [P in keyof T]?: P extends ' $fragmentName' | '__typename' ? T[P] : never };
import type { DocumentTypeDecoration } from '@graphql-typed-document-node/core';
export type AccountPreferencesInput = {
  theme: string;
  textSize: string;
  sendWithEnter: boolean;
  defaultModel: string;
  responseLanguage: string;
};

export type ConversationHistoryInput = {
  action: string;
  scope?: string;
  ids?: Array<string | number>;
  confirmation?: string;
};

export type ProjectInput = {
  id?: string | number | null | undefined;
  name: string;
  description?: string;
  instructions?: string;
  color?: string;
  revision?: number;
};

export type SkillResourceInput = {
  path: string;
  content: string;
};

export type SkillInput = {
  automatic?: boolean | null | undefined;
  resources?: Array<SkillResourceInput> | null | undefined;
  id?: string | number | null | undefined;
  name: string;
  slug: string;
  description?: string;
  instructions: string;
  enabled?: boolean;
  revision?: number;
};

export type LibraryFilter = {
  folderId?: string | number | null | undefined;
  search?: string;
  kind?: string;
  origin?: string;
  sort?: string;
  starred?: boolean;
  after?: string;
  limit?: number;
};

export type LibraryPatch = {
  id: string | number;
  name?: string | null | undefined;
  starred?: boolean | null | undefined;
  revision: number;
};

export type UserFieldsFragment = { id: string; name: string; email: string; instructions: string };

export type ConversationFieldsFragment = {
  projectId: string;
  archived: boolean;
  archivedAt: number;
  titleStatus: string;
  titleRevision: number;
  id: string;
  title: string;
  model: string;
  pinned: boolean;
  updatedAt: number;
};

export type AttachmentFieldsFragment = {
  id: string;
  name: string;
  mime: string;
  size: number;
  content: string;
};

export type MetaFieldsFragment = {
  pluginDraft: string;
  pluginIds: Array<string>;
  pluginsPaused: boolean;
  fallbackFrom: string;
  routeAttempts: number;
  memoryJobId: string;
  memoryIds: Array<string>;
  provider: string;
  searchProvider: string;
  searchStatus: string;
  mode: string;
  webSearch: boolean;
  actualModel: string;
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
  firstTokenMs: number;
  finishReason: string;
  contextTrimmed: boolean;
  work: {
    outcome: string;
    steps: Array<{ tool: string; status: string; durationMs: number; cached: boolean }>;
  } | null;
  imageGeneration: {
    state: string;
    prompt: string;
    provider: string;
    model: string;
    width: number;
    height: number;
    startedAt: number;
    durationMs: number;
    error: string;
  } | null;
  images: Array<{
    id: string;
    url: string;
    sourceUrl: string;
    title: string;
    attribution: string;
    license: string;
  }>;
  presentation: { version: number; data: string } | null;
  skills: Array<{
    id: string;
    name: string;
    slug: string;
    automatic: boolean;
    resources: Array<string>;
    revision: number;
  }>;
  citations: Array<{ url: string; startIndex: number; endIndex: number }>;
  sources: Array<{ url: string; title: string; snippet: string; publisher: string; date: string }>;
};

export type MessageFieldsFragment = {
  id: string;
  role: string;
  content: string;
  status: string;
  model: string;
  createdAt: number;
  versionCount: number;
  attachments: Array<{ id: string; name: string; mime: string; size: number; content: string }>;
  meta: {
    pluginDraft: string;
    pluginIds: Array<string>;
    pluginsPaused: boolean;
    fallbackFrom: string;
    routeAttempts: number;
    memoryJobId: string;
    memoryIds: Array<string>;
    provider: string;
    searchProvider: string;
    searchStatus: string;
    mode: string;
    webSearch: boolean;
    actualModel: string;
    inputTokens: number;
    outputTokens: number;
    durationMs: number;
    firstTokenMs: number;
    finishReason: string;
    contextTrimmed: boolean;
    work: {
      outcome: string;
      steps: Array<{ tool: string; status: string; durationMs: number; cached: boolean }>;
    } | null;
    imageGeneration: {
      state: string;
      prompt: string;
      provider: string;
      model: string;
      width: number;
      height: number;
      startedAt: number;
      durationMs: number;
      error: string;
    } | null;
    images: Array<{
      id: string;
      url: string;
      sourceUrl: string;
      title: string;
      attribution: string;
      license: string;
    }>;
    presentation: { version: number; data: string } | null;
    skills: Array<{
      id: string;
      name: string;
      slug: string;
      automatic: boolean;
      resources: Array<string>;
      revision: number;
    }>;
    citations: Array<{ url: string; startIndex: number; endIndex: number }>;
    sources: Array<{
      url: string;
      title: string;
      snippet: string;
      publisher: string;
      date: string;
    }>;
  };
};

export type SessionQueryVariables = Exact<{ [key: string]: never }>;

export type SessionQuery = {
  session: {
    configured: boolean;
    models: Array<string>;
    registration: boolean;
    user: { id: string; name: string; email: string; instructions: string } | null;
    modelCatalog: Array<{
      discoveryState: string;
      discovered: boolean;
      providerLabel: string;
      description: string;
      contextWindow: number;
      maxOutputTokens: number;
      unavailableReason: string;
      maxImages: number;
      tools: boolean;
      id: string;
      label: string;
      provider: string;
      vision: boolean;
      pdf: boolean;
      audio: boolean;
      video: boolean;
      webSearch: boolean;
      configured: boolean;
    }>;
    capabilities: {
      webSearch: boolean;
      pdf: boolean;
      images: boolean;
      office: boolean;
      fileGeneration: boolean;
      imageGeneration: boolean;
      transcription: boolean;
      speech: boolean;
    };
  };
};

export type ConversationsQueryVariables = Exact<{
  search: string;
  limit: number;
  offset: number;
}>;

export type ConversationsQuery = {
  conversations: Array<{
    projectId: string;
    archived: boolean;
    archivedAt: number;
    titleStatus: string;
    titleRevision: number;
    id: string;
    title: string;
    model: string;
    pinned: boolean;
    updatedAt: number;
  }>;
};

export type ConversationQueryVariables = Exact<{
  id: string | number;
}>;

export type ConversationQuery = {
  conversation: {
    conversation: {
      projectId: string;
      archived: boolean;
      archivedAt: number;
      titleStatus: string;
      titleRevision: number;
      id: string;
      title: string;
      model: string;
      pinned: boolean;
      updatedAt: number;
    };
    messages: Array<{
      id: string;
      role: string;
      content: string;
      status: string;
      model: string;
      createdAt: number;
      versionCount: number;
      attachments: Array<{ id: string; name: string; mime: string; size: number; content: string }>;
      meta: {
        pluginDraft: string;
        pluginIds: Array<string>;
        pluginsPaused: boolean;
        fallbackFrom: string;
        routeAttempts: number;
        memoryJobId: string;
        memoryIds: Array<string>;
        provider: string;
        searchProvider: string;
        searchStatus: string;
        mode: string;
        webSearch: boolean;
        actualModel: string;
        inputTokens: number;
        outputTokens: number;
        durationMs: number;
        firstTokenMs: number;
        finishReason: string;
        contextTrimmed: boolean;
        work: {
          outcome: string;
          steps: Array<{ tool: string; status: string; durationMs: number; cached: boolean }>;
        } | null;
        imageGeneration: {
          state: string;
          prompt: string;
          provider: string;
          model: string;
          width: number;
          height: number;
          startedAt: number;
          durationMs: number;
          error: string;
        } | null;
        images: Array<{
          id: string;
          url: string;
          sourceUrl: string;
          title: string;
          attribution: string;
          license: string;
        }>;
        presentation: { version: number; data: string } | null;
        skills: Array<{
          id: string;
          name: string;
          slug: string;
          automatic: boolean;
          resources: Array<string>;
          revision: number;
        }>;
        citations: Array<{ url: string; startIndex: number; endIndex: number }>;
        sources: Array<{
          url: string;
          title: string;
          snippet: string;
          publisher: string;
          date: string;
        }>;
      };
    }>;
  };
};

export type FilesQueryVariables = Exact<{ [key: string]: never }>;

export type FilesQuery = {
  files: Array<{ id: string; name: string; mime: string; size: number; content: string }>;
};

export type ResponseVersionsQueryVariables = Exact<{
  conversationId: string | number;
  messageId: string | number;
}>;

export type ResponseVersionsQuery = {
  responseVersions: Array<{
    id: string;
    content: string;
    status: string;
    model: string;
    createdAt: number;
    current: boolean;
    attachments: Array<{ id: string; name: string; mime: string; size: number; content: string }>;
    meta: {
      pluginDraft: string;
      pluginIds: Array<string>;
      pluginsPaused: boolean;
      fallbackFrom: string;
      routeAttempts: number;
      memoryJobId: string;
      memoryIds: Array<string>;
      provider: string;
      searchProvider: string;
      searchStatus: string;
      mode: string;
      webSearch: boolean;
      actualModel: string;
      inputTokens: number;
      outputTokens: number;
      durationMs: number;
      firstTokenMs: number;
      finishReason: string;
      contextTrimmed: boolean;
      work: {
        outcome: string;
        steps: Array<{ tool: string; status: string; durationMs: number; cached: boolean }>;
      } | null;
      imageGeneration: {
        state: string;
        prompt: string;
        provider: string;
        model: string;
        width: number;
        height: number;
        startedAt: number;
        durationMs: number;
        error: string;
      } | null;
      images: Array<{
        id: string;
        url: string;
        sourceUrl: string;
        title: string;
        attribution: string;
        license: string;
      }>;
      presentation: { version: number; data: string } | null;
      skills: Array<{
        id: string;
        name: string;
        slug: string;
        automatic: boolean;
        resources: Array<string>;
        revision: number;
      }>;
      citations: Array<{ url: string; startIndex: number; endIndex: number }>;
      sources: Array<{
        url: string;
        title: string;
        snippet: string;
        publisher: string;
        date: string;
      }>;
    };
  }>;
};

export type CreateConversationMutationVariables = Exact<{
  model: string;
  projectId?: string | number | null | undefined;
}>;

export type CreateConversationMutation = {
  createConversation: {
    projectId: string;
    archived: boolean;
    archivedAt: number;
    titleStatus: string;
    titleRevision: number;
    id: string;
    title: string;
    model: string;
    pinned: boolean;
    updatedAt: number;
  };
};

export type UpdateConversationMutationVariables = Exact<{
  id: string | number;
  title?: string | null | undefined;
  pinned?: boolean | null | undefined;
}>;

export type UpdateConversationMutation = {
  updateConversation: {
    projectId: string;
    archived: boolean;
    archivedAt: number;
    titleStatus: string;
    titleRevision: number;
    id: string;
    title: string;
    model: string;
    pinned: boolean;
    updatedAt: number;
  };
};

export type DeleteConversationMutationVariables = Exact<{
  id: string | number;
}>;

export type DeleteConversationMutation = { deleteConversation: boolean };

export type UpdateProfileMutationVariables = Exact<{
  name: string;
  instructions: string;
}>;

export type UpdateProfileMutation = {
  updateProfile: { id: string; name: string; email: string; instructions: string };
};

export type DeleteFileMutationVariables = Exact<{
  id: string | number;
}>;

export type DeleteFileMutation = { deleteFile: boolean };

export type ForkConversationMutationVariables = Exact<{
  id: string | number;
  messageId: string | number;
  content?: string | null | undefined;
}>;

export type ForkConversationMutation = {
  forkConversation: {
    conversation: {
      projectId: string;
      archived: boolean;
      archivedAt: number;
      titleStatus: string;
      titleRevision: number;
      id: string;
      title: string;
      model: string;
      pinned: boolean;
      updatedAt: number;
    };
    messages: Array<{
      id: string;
      role: string;
      content: string;
      status: string;
      model: string;
      createdAt: number;
      versionCount: number;
      attachments: Array<{ id: string; name: string; mime: string; size: number; content: string }>;
      meta: {
        pluginDraft: string;
        pluginIds: Array<string>;
        pluginsPaused: boolean;
        fallbackFrom: string;
        routeAttempts: number;
        memoryJobId: string;
        memoryIds: Array<string>;
        provider: string;
        searchProvider: string;
        searchStatus: string;
        mode: string;
        webSearch: boolean;
        actualModel: string;
        inputTokens: number;
        outputTokens: number;
        durationMs: number;
        firstTokenMs: number;
        finishReason: string;
        contextTrimmed: boolean;
        work: {
          outcome: string;
          steps: Array<{ tool: string; status: string; durationMs: number; cached: boolean }>;
        } | null;
        imageGeneration: {
          state: string;
          prompt: string;
          provider: string;
          model: string;
          width: number;
          height: number;
          startedAt: number;
          durationMs: number;
          error: string;
        } | null;
        images: Array<{
          id: string;
          url: string;
          sourceUrl: string;
          title: string;
          attribution: string;
          license: string;
        }>;
        presentation: { version: number; data: string } | null;
        skills: Array<{
          id: string;
          name: string;
          slug: string;
          automatic: boolean;
          resources: Array<string>;
          revision: number;
        }>;
        citations: Array<{ url: string; startIndex: number; endIndex: number }>;
        sources: Array<{
          url: string;
          title: string;
          snippet: string;
          publisher: string;
          date: string;
        }>;
      };
    }>;
  };
};

export type RestoreResponseMutationVariables = Exact<{
  conversationId: string | number;
  messageId: string | number;
  versionId: string | number;
}>;

export type RestoreResponseMutation = {
  restoreResponse: {
    id: string;
    role: string;
    content: string;
    status: string;
    model: string;
    createdAt: number;
    versionCount: number;
    attachments: Array<{ id: string; name: string; mime: string; size: number; content: string }>;
    meta: {
      pluginDraft: string;
      pluginIds: Array<string>;
      pluginsPaused: boolean;
      fallbackFrom: string;
      routeAttempts: number;
      memoryJobId: string;
      memoryIds: Array<string>;
      provider: string;
      searchProvider: string;
      searchStatus: string;
      mode: string;
      webSearch: boolean;
      actualModel: string;
      inputTokens: number;
      outputTokens: number;
      durationMs: number;
      firstTokenMs: number;
      finishReason: string;
      contextTrimmed: boolean;
      work: {
        outcome: string;
        steps: Array<{ tool: string; status: string; durationMs: number; cached: boolean }>;
      } | null;
      imageGeneration: {
        state: string;
        prompt: string;
        provider: string;
        model: string;
        width: number;
        height: number;
        startedAt: number;
        durationMs: number;
        error: string;
      } | null;
      images: Array<{
        id: string;
        url: string;
        sourceUrl: string;
        title: string;
        attribution: string;
        license: string;
      }>;
      presentation: { version: number; data: string } | null;
      skills: Array<{
        id: string;
        name: string;
        slug: string;
        automatic: boolean;
        resources: Array<string>;
        revision: number;
      }>;
      citations: Array<{ url: string; startIndex: number; endIndex: number }>;
      sources: Array<{
        url: string;
        title: string;
        snippet: string;
        publisher: string;
        date: string;
      }>;
    };
  };
};

export type MemoryFieldsFragment = {
  origin: string;
  id: string;
  content: string;
  category: string;
  sourceMessageId: string | null;
  createdAt: number;
  updatedAt: number;
};

export type MemoryStateQueryVariables = Exact<{ [key: string]: never }>;

export type MemoryStateQuery = {
  memory: {
    automatic: boolean;
    enabled: boolean;
    items: Array<{
      origin: string;
      id: string;
      content: string;
      category: string;
      sourceMessageId: string | null;
      createdAt: number;
      updatedAt: number;
    }>;
  };
};

export type SetMemoryEnabledMutationVariables = Exact<{
  enabled: boolean;
}>;

export type SetMemoryEnabledMutation = { setMemoryEnabled: boolean };

export type SaveMemoryMutationVariables = Exact<{
  id?: string | number | null | undefined;
  content: string;
  category: string;
  sourceMessageId?: string | number | null | undefined;
}>;

export type SaveMemoryMutation = {
  saveMemory: {
    origin: string;
    id: string;
    content: string;
    category: string;
    sourceMessageId: string | null;
    createdAt: number;
    updatedAt: number;
  };
};

export type DeleteMemoryMutationVariables = Exact<{
  id: string | number;
}>;

export type DeleteMemoryMutation = { deleteMemory: boolean };

export type ClearMemoryMutationVariables = Exact<{ [key: string]: never }>;

export type ClearMemoryMutation = { clearMemory: boolean };

export type SetAutomaticMemoryMutationVariables = Exact<{
  automatic: boolean;
}>;

export type SetAutomaticMemoryMutation = { setAutomaticMemory: boolean };

export type MemoryJobQueryVariables = Exact<{
  id: string | number;
}>;

export type MemoryJobQuery = { memoryJob: { id: string; status: string; changed: number } };

export type ConversationTitlesQueryVariables = Exact<{
  ids: Array<string | number> | string | number;
}>;

export type ConversationTitlesQuery = {
  conversationTitles: Array<{
    projectId: string;
    archived: boolean;
    archivedAt: number;
    titleStatus: string;
    titleRevision: number;
    id: string;
    title: string;
    model: string;
    pinned: boolean;
    updatedAt: number;
  }>;
};

export type AccountPreferenceFieldsFragment = {
  theme: string;
  textSize: string;
  sendWithEnter: boolean;
  defaultModel: string;
  responseLanguage: string;
};

export type AccountPreferencesQueryVariables = Exact<{ [key: string]: never }>;

export type AccountPreferencesQuery = {
  accountPreferences: {
    theme: string;
    textSize: string;
    sendWithEnter: boolean;
    defaultModel: string;
    responseLanguage: string;
  };
};

export type SaveAccountPreferencesMutationVariables = Exact<{
  input: AccountPreferencesInput;
}>;

export type SaveAccountPreferencesMutation = {
  saveAccountPreferences: {
    theme: string;
    textSize: string;
    sendWithEnter: boolean;
    defaultModel: string;
    responseLanguage: string;
  };
};

export type AccountStatsQueryVariables = Exact<{ [key: string]: never }>;

export type AccountStatsQuery = {
  accountStats: {
    conversations: number;
    messages: number;
    files: number;
    fileBytes: number;
    memories: number;
  };
};

export type SearchConversationsQueryVariables = Exact<{
  scope: string;
  text: string;
  pinned: boolean;
  limit: number;
  offset: number;
}>;

export type SearchConversationsQuery = {
  searchConversations: {
    hasMore: boolean;
    results: Array<{
      excerpt: string;
      messageId: string;
      openedAt: number;
      conversation: {
        projectId: string;
        archived: boolean;
        archivedAt: number;
        titleStatus: string;
        titleRevision: number;
        id: string;
        title: string;
        model: string;
        pinned: boolean;
        updatedAt: number;
      };
    }>;
  };
};

export type RecordConversationOpenedMutationVariables = Exact<{
  id: string | number;
}>;

export type RecordConversationOpenedMutation = { recordConversationOpened: boolean };

export type ConversationHistoryStatsQueryVariables = Exact<{ [key: string]: never }>;

export type ConversationHistoryStatsQuery = {
  conversationHistoryStats: { active: number; archived: number; total: number };
};

export type ManageConversationHistoryMutationVariables = Exact<{
  input: ConversationHistoryInput;
}>;

export type ManageConversationHistoryMutation = {
  manageConversationHistory: { affected: number; userId: string };
};

export type ProjectSummaryFragment = {
  id: string;
  name: string;
  description: string;
  color: string;
  revision: number;
  createdAt: number;
  updatedAt: number;
  conversationCount: number;
  fileCount: number;
};

export type ProjectsQueryVariables = Exact<{ [key: string]: never }>;

export type ProjectsQuery = {
  projects: Array<{
    id: string;
    name: string;
    description: string;
    color: string;
    revision: number;
    createdAt: number;
    updatedAt: number;
    conversationCount: number;
    fileCount: number;
  }>;
};

export type ProjectQueryVariables = Exact<{
  id: string | number;
}>;

export type ProjectQuery = {
  project: {
    instructions: string;
    id: string;
    name: string;
    description: string;
    color: string;
    revision: number;
    createdAt: number;
    updatedAt: number;
    conversationCount: number;
    fileCount: number;
    files: Array<{ id: string; name: string; mime: string; size: number; content: string }>;
  };
};

export type ProjectConversationsQueryVariables = Exact<{
  id: string | number;
  search: string;
  limit: number;
  offset: number;
}>;

export type ProjectConversationsQuery = {
  projectConversations: Array<{
    projectId: string;
    archived: boolean;
    archivedAt: number;
    titleStatus: string;
    titleRevision: number;
    id: string;
    title: string;
    model: string;
    pinned: boolean;
    updatedAt: number;
  }>;
};

export type SaveProjectMutationVariables = Exact<{
  input: ProjectInput;
}>;

export type SaveProjectMutation = {
  saveProject: {
    instructions: string;
    id: string;
    name: string;
    description: string;
    color: string;
    revision: number;
    createdAt: number;
    updatedAt: number;
    conversationCount: number;
    fileCount: number;
    files: Array<{ id: string; name: string; mime: string; size: number; content: string }>;
  };
};

export type DeleteProjectMutationVariables = Exact<{
  id: string | number;
  confirmation: string;
}>;

export type DeleteProjectMutation = { deleteProject: boolean };

export type SetProjectFileMutationVariables = Exact<{
  projectId: string | number;
  fileId: string | number;
  linked: boolean;
}>;

export type SetProjectFileMutation = { setProjectFile: boolean };

export type AssignConversationProjectMutationVariables = Exact<{
  id: string | number;
  projectId?: string | number | null | undefined;
}>;

export type AssignConversationProjectMutation = { assignConversationProject: boolean };

export type SkillSummaryFragment = {
  id: string;
  name: string;
  slug: string;
  description: string;
  automatic: boolean;
  resourceCount: number;
  enabled: boolean;
  revision: number;
  createdAt: number;
  updatedAt: number;
};

export type SkillTemplateFieldsFragment = {
  id: string;
  name: string;
  slug: string;
  description: string;
  instructions: string;
};

export type SkillsQueryVariables = Exact<{ [key: string]: never }>;

export type SkillsQuery = {
  skills: Array<{
    id: string;
    name: string;
    slug: string;
    description: string;
    automatic: boolean;
    resourceCount: number;
    enabled: boolean;
    revision: number;
    createdAt: number;
    updatedAt: number;
  }>;
};

export type SkillQueryVariables = Exact<{
  id: string | number;
}>;

export type SkillQuery = {
  skill: {
    instructions: string;
    id: string;
    name: string;
    slug: string;
    description: string;
    automatic: boolean;
    resourceCount: number;
    enabled: boolean;
    revision: number;
    createdAt: number;
    updatedAt: number;
    resources: Array<{ path: string; content: string }>;
  };
};

export type SkillTemplatesQueryVariables = Exact<{ [key: string]: never }>;

export type SkillTemplatesQuery = {
  skillTemplates: Array<{
    id: string;
    name: string;
    slug: string;
    description: string;
    instructions: string;
  }>;
};

export type SaveSkillMutationVariables = Exact<{
  input: SkillInput;
}>;

export type SaveSkillMutation = {
  saveSkill: {
    instructions: string;
    id: string;
    name: string;
    slug: string;
    description: string;
    automatic: boolean;
    resourceCount: number;
    enabled: boolean;
    revision: number;
    createdAt: number;
    updatedAt: number;
    resources: Array<{ path: string; content: string }>;
  };
};

export type DeleteSkillMutationVariables = Exact<{
  id: string | number;
  revision: number;
}>;

export type DeleteSkillMutation = { deleteSkill: boolean };

export type PreviewSkillImportMutationVariables = Exact<{
  filename: string;
  data: string;
}>;

export type PreviewSkillImportMutation = {
  previewSkillImport: {
    warnings: Array<string>;
    draft: { id: string; name: string; slug: string; description: string; instructions: string };
    resources: Array<{ path: string; content: string }>;
  };
};

export type LibraryFileFieldsFragment = {
  id: string;
  name: string;
  mime: string;
  size: number;
  createdAt: number;
  origin: string;
  starred: boolean;
  revision: number;
  references: number;
  projects: number;
};

export type LibrarySourceFieldsFragment = {
  conversationId: string;
  title: string;
  messageId: string;
  versionId: string;
  role: string;
  archived: boolean;
  createdAt: number;
};

export type LibraryQueryVariables = Exact<{
  input: LibraryFilter;
}>;

export type LibraryQuery = {
  library: {
    hasMore: boolean;
    cursor: string;
    items: Array<{
      id: string;
      name: string;
      mime: string;
      size: number;
      createdAt: number;
      origin: string;
      starred: boolean;
      revision: number;
      references: number;
      projects: number;
    }>;
  };
};

export type LibraryFileQueryVariables = Exact<{
  id: string | number;
  sourceOffset: number;
}>;

export type LibraryFileQuery = {
  libraryFile: {
    hasMoreSources: boolean;
    file: {
      id: string;
      name: string;
      mime: string;
      size: number;
      createdAt: number;
      origin: string;
      starred: boolean;
      revision: number;
      references: number;
      projects: number;
    };
    sources: Array<{
      conversationId: string;
      title: string;
      messageId: string;
      versionId: string;
      role: string;
      archived: boolean;
      createdAt: number;
    }>;
    projects: Array<{ id: string; name: string }>;
  };
};

export type LibraryStatsQueryVariables = Exact<{ [key: string]: never }>;

export type LibraryStatsQuery = {
  libraryStats: {
    count: number;
    bytes: number;
    generated: number;
    images: number;
    starred: number;
    maxFiles: number;
    maxBytes: number;
  };
};

export type UpdateLibraryFileMutationVariables = Exact<{
  input: LibraryPatch;
}>;

export type UpdateLibraryFileMutation = {
  updateLibraryFile: {
    id: string;
    name: string;
    mime: string;
    size: number;
    createdAt: number;
    origin: string;
    starred: boolean;
    revision: number;
    references: number;
    projects: number;
  };
};

export type SkillPackageQueryVariables = Exact<{
  id: string | number;
  revision: number;
}>;

export type SkillPackageQuery = { skillPackage: { filename: string; data: string } };

export type LibraryFoldersQueryVariables = Exact<{ [key: string]: never }>;

export type LibraryFoldersQuery = {
  libraryFolders: Array<{
    id: string;
    name: string;
    revision: number;
    createdAt: number;
    count: number;
  }>;
};

export type SaveLibraryFolderMutationVariables = Exact<{
  id: string | number;
  name: string;
  revision: number;
}>;

export type SaveLibraryFolderMutation = {
  saveLibraryFolder: {
    id: string;
    name: string;
    revision: number;
    createdAt: number;
    count: number;
  };
};

export type DeleteLibraryFolderMutationVariables = Exact<{
  id: string | number;
  revision: number;
}>;

export type DeleteLibraryFolderMutation = { deleteLibraryFolder: boolean };

export type MoveLibraryFileMutationVariables = Exact<{
  id: string | number;
  folderId: string | number;
  revision: number;
}>;

export type MoveLibraryFileMutation = {
  moveLibraryFile: {
    id: string;
    name: string;
    mime: string;
    size: number;
    createdAt: number;
    origin: string;
    starred: boolean;
    revision: number;
    references: number;
    projects: number;
  };
};

export class TypedDocumentString<TResult, TVariables>
  extends String
  implements DocumentTypeDecoration<TResult, TVariables>
{
  __apiType?: NonNullable<DocumentTypeDecoration<TResult, TVariables>['__apiType']>;
  private value: string;
  public __meta__?: Record<string, any> | undefined;

  constructor(value: string, __meta__?: Record<string, any> | undefined) {
    super(value);
    this.value = value;
    this.__meta__ = __meta__;
  }

  override toString(): string & DocumentTypeDecoration<TResult, TVariables> {
    return this.value;
  }
}
export const UserFieldsFragmentDoc = new TypedDocumentString(
  `
    fragment UserFields on User {
  id
  name
  email
  instructions
}
    `,
  { fragmentName: 'UserFields' },
) as unknown as TypedDocumentString<UserFieldsFragment, unknown>;
export const ConversationFieldsFragmentDoc = new TypedDocumentString(
  `
    fragment ConversationFields on Conversation {
  projectId
  archived
  archivedAt
  titleStatus
  titleRevision
  id
  title
  model
  pinned
  updatedAt
}
    `,
  { fragmentName: 'ConversationFields' },
) as unknown as TypedDocumentString<ConversationFieldsFragment, unknown>;
export const AttachmentFieldsFragmentDoc = new TypedDocumentString(
  `
    fragment AttachmentFields on Attachment {
  id
  name
  mime
  size
  content
}
    `,
  { fragmentName: 'AttachmentFields' },
) as unknown as TypedDocumentString<AttachmentFieldsFragment, unknown>;
export const MetaFieldsFragmentDoc = new TypedDocumentString(
  `
    fragment MetaFields on MessageMeta {
  work {
    outcome
    steps {
      tool
      status
      durationMs
      cached
    }
  }
  pluginDraft
  pluginIds
  pluginsPaused
  imageGeneration {
    state
    prompt
    provider
    model
    width
    height
    startedAt
    durationMs
    error
  }
  fallbackFrom
  routeAttempts
  images {
    id
    url
    sourceUrl
    title
    attribution
    license
  }
  presentation {
    version
    data
  }
  skills {
    id
    name
    slug
    automatic
    resources
    revision
  }
  memoryJobId
  memoryIds
  provider
  searchProvider
  searchStatus
  citations {
    url
    startIndex
    endIndex
  }
  mode
  webSearch
  actualModel
  inputTokens
  outputTokens
  durationMs
  firstTokenMs
  finishReason
  contextTrimmed
  sources {
    url
    title
    snippet
    publisher
    date
  }
}
    `,
  { fragmentName: 'MetaFields' },
) as unknown as TypedDocumentString<MetaFieldsFragment, unknown>;
export const MessageFieldsFragmentDoc = new TypedDocumentString(
  `
    fragment MessageFields on Message {
  id
  role
  content
  status
  model
  createdAt
  versionCount
  attachments {
    ...AttachmentFields
  }
  meta {
    ...MetaFields
  }
}
    fragment AttachmentFields on Attachment {
  id
  name
  mime
  size
  content
}
fragment MetaFields on MessageMeta {
  work {
    outcome
    steps {
      tool
      status
      durationMs
      cached
    }
  }
  pluginDraft
  pluginIds
  pluginsPaused
  imageGeneration {
    state
    prompt
    provider
    model
    width
    height
    startedAt
    durationMs
    error
  }
  fallbackFrom
  routeAttempts
  images {
    id
    url
    sourceUrl
    title
    attribution
    license
  }
  presentation {
    version
    data
  }
  skills {
    id
    name
    slug
    automatic
    resources
    revision
  }
  memoryJobId
  memoryIds
  provider
  searchProvider
  searchStatus
  citations {
    url
    startIndex
    endIndex
  }
  mode
  webSearch
  actualModel
  inputTokens
  outputTokens
  durationMs
  firstTokenMs
  finishReason
  contextTrimmed
  sources {
    url
    title
    snippet
    publisher
    date
  }
}`,
  { fragmentName: 'MessageFields' },
) as unknown as TypedDocumentString<MessageFieldsFragment, unknown>;
export const MemoryFieldsFragmentDoc = new TypedDocumentString(
  `
    fragment MemoryFields on Memory {
  origin
  id
  content
  category
  sourceMessageId
  createdAt
  updatedAt
}
    `,
  { fragmentName: 'MemoryFields' },
) as unknown as TypedDocumentString<MemoryFieldsFragment, unknown>;
export const AccountPreferenceFieldsFragmentDoc = new TypedDocumentString(
  `
    fragment AccountPreferenceFields on AccountPreferences {
  theme
  textSize
  sendWithEnter
  defaultModel
  responseLanguage
}
    `,
  { fragmentName: 'AccountPreferenceFields' },
) as unknown as TypedDocumentString<AccountPreferenceFieldsFragment, unknown>;
export const ProjectSummaryFragmentDoc = new TypedDocumentString(
  `
    fragment ProjectSummary on Project {
  id
  name
  description
  color
  revision
  createdAt
  updatedAt
  conversationCount
  fileCount
}
    `,
  { fragmentName: 'ProjectSummary' },
) as unknown as TypedDocumentString<ProjectSummaryFragment, unknown>;
export const SkillSummaryFragmentDoc = new TypedDocumentString(
  `
    fragment SkillSummary on Skill {
  id
  name
  slug
  description
  automatic
  resourceCount
  enabled
  revision
  createdAt
  updatedAt
}
    `,
  { fragmentName: 'SkillSummary' },
) as unknown as TypedDocumentString<SkillSummaryFragment, unknown>;
export const SkillTemplateFieldsFragmentDoc = new TypedDocumentString(
  `
    fragment SkillTemplateFields on SkillTemplate {
  id
  name
  slug
  description
  instructions
}
    `,
  { fragmentName: 'SkillTemplateFields' },
) as unknown as TypedDocumentString<SkillTemplateFieldsFragment, unknown>;
export const LibraryFileFieldsFragmentDoc = new TypedDocumentString(
  `
    fragment LibraryFileFields on LibraryFile {
  id
  name
  mime
  size
  createdAt
  origin
  starred
  revision
  references
  projects
}
    `,
  { fragmentName: 'LibraryFileFields' },
) as unknown as TypedDocumentString<LibraryFileFieldsFragment, unknown>;
export const LibrarySourceFieldsFragmentDoc = new TypedDocumentString(
  `
    fragment LibrarySourceFields on LibrarySource {
  conversationId
  title
  messageId
  versionId
  role
  archived
  createdAt
}
    `,
  { fragmentName: 'LibrarySourceFields' },
) as unknown as TypedDocumentString<LibrarySourceFieldsFragment, unknown>;
export const SessionDocument = new TypedDocumentString(`
    query Session {
  session {
    user {
      ...UserFields
    }
    configured
    models
    modelCatalog {
      discoveryState
      discovered
      providerLabel
      description
      contextWindow
      maxOutputTokens
      unavailableReason
      maxImages
      tools
      id
      label
      provider
      vision
      pdf
      audio
      video
      webSearch
      configured
    }
    registration
    capabilities {
      webSearch
      pdf
      images
      office
      fileGeneration
      imageGeneration
      transcription
      speech
    }
  }
}
    fragment UserFields on User {
  id
  name
  email
  instructions
}`) as unknown as TypedDocumentString<SessionQuery, SessionQueryVariables>;
export const ConversationsDocument = new TypedDocumentString(`
    query Conversations($search: String!, $limit: Int!, $offset: Int!) {
  conversations(search: $search, limit: $limit, offset: $offset) {
    ...ConversationFields
  }
}
    fragment ConversationFields on Conversation {
  projectId
  archived
  archivedAt
  titleStatus
  titleRevision
  id
  title
  model
  pinned
  updatedAt
}`) as unknown as TypedDocumentString<ConversationsQuery, ConversationsQueryVariables>;
export const ConversationDocument = new TypedDocumentString(`
    query Conversation($id: ID!) {
  conversation(id: $id) {
    conversation {
      ...ConversationFields
    }
    messages {
      ...MessageFields
    }
  }
}
    fragment ConversationFields on Conversation {
  projectId
  archived
  archivedAt
  titleStatus
  titleRevision
  id
  title
  model
  pinned
  updatedAt
}
fragment AttachmentFields on Attachment {
  id
  name
  mime
  size
  content
}
fragment MetaFields on MessageMeta {
  work {
    outcome
    steps {
      tool
      status
      durationMs
      cached
    }
  }
  pluginDraft
  pluginIds
  pluginsPaused
  imageGeneration {
    state
    prompt
    provider
    model
    width
    height
    startedAt
    durationMs
    error
  }
  fallbackFrom
  routeAttempts
  images {
    id
    url
    sourceUrl
    title
    attribution
    license
  }
  presentation {
    version
    data
  }
  skills {
    id
    name
    slug
    automatic
    resources
    revision
  }
  memoryJobId
  memoryIds
  provider
  searchProvider
  searchStatus
  citations {
    url
    startIndex
    endIndex
  }
  mode
  webSearch
  actualModel
  inputTokens
  outputTokens
  durationMs
  firstTokenMs
  finishReason
  contextTrimmed
  sources {
    url
    title
    snippet
    publisher
    date
  }
}
fragment MessageFields on Message {
  id
  role
  content
  status
  model
  createdAt
  versionCount
  attachments {
    ...AttachmentFields
  }
  meta {
    ...MetaFields
  }
}`) as unknown as TypedDocumentString<ConversationQuery, ConversationQueryVariables>;
export const FilesDocument = new TypedDocumentString(`
    query Files {
  files {
    ...AttachmentFields
  }
}
    fragment AttachmentFields on Attachment {
  id
  name
  mime
  size
  content
}`) as unknown as TypedDocumentString<FilesQuery, FilesQueryVariables>;
export const ResponseVersionsDocument = new TypedDocumentString(`
    query ResponseVersions($conversationId: ID!, $messageId: ID!) {
  responseVersions(conversationId: $conversationId, messageId: $messageId) {
    id
    content
    status
    model
    createdAt
    current
    attachments {
      ...AttachmentFields
    }
    meta {
      ...MetaFields
    }
  }
}
    fragment AttachmentFields on Attachment {
  id
  name
  mime
  size
  content
}
fragment MetaFields on MessageMeta {
  work {
    outcome
    steps {
      tool
      status
      durationMs
      cached
    }
  }
  pluginDraft
  pluginIds
  pluginsPaused
  imageGeneration {
    state
    prompt
    provider
    model
    width
    height
    startedAt
    durationMs
    error
  }
  fallbackFrom
  routeAttempts
  images {
    id
    url
    sourceUrl
    title
    attribution
    license
  }
  presentation {
    version
    data
  }
  skills {
    id
    name
    slug
    automatic
    resources
    revision
  }
  memoryJobId
  memoryIds
  provider
  searchProvider
  searchStatus
  citations {
    url
    startIndex
    endIndex
  }
  mode
  webSearch
  actualModel
  inputTokens
  outputTokens
  durationMs
  firstTokenMs
  finishReason
  contextTrimmed
  sources {
    url
    title
    snippet
    publisher
    date
  }
}`) as unknown as TypedDocumentString<ResponseVersionsQuery, ResponseVersionsQueryVariables>;
export const CreateConversationDocument = new TypedDocumentString(`
    mutation CreateConversation($model: String!, $projectId: ID) {
  createConversation(model: $model, projectId: $projectId) {
    ...ConversationFields
  }
}
    fragment ConversationFields on Conversation {
  projectId
  archived
  archivedAt
  titleStatus
  titleRevision
  id
  title
  model
  pinned
  updatedAt
}`) as unknown as TypedDocumentString<
  CreateConversationMutation,
  CreateConversationMutationVariables
>;
export const UpdateConversationDocument = new TypedDocumentString(`
    mutation UpdateConversation($id: ID!, $title: String, $pinned: Boolean) {
  updateConversation(id: $id, title: $title, pinned: $pinned) {
    ...ConversationFields
  }
}
    fragment ConversationFields on Conversation {
  projectId
  archived
  archivedAt
  titleStatus
  titleRevision
  id
  title
  model
  pinned
  updatedAt
}`) as unknown as TypedDocumentString<
  UpdateConversationMutation,
  UpdateConversationMutationVariables
>;
export const DeleteConversationDocument = new TypedDocumentString(`
    mutation DeleteConversation($id: ID!) {
  deleteConversation(id: $id)
}
    `) as unknown as TypedDocumentString<
  DeleteConversationMutation,
  DeleteConversationMutationVariables
>;
export const UpdateProfileDocument = new TypedDocumentString(`
    mutation UpdateProfile($name: String!, $instructions: String!) {
  updateProfile(name: $name, instructions: $instructions) {
    ...UserFields
  }
}
    fragment UserFields on User {
  id
  name
  email
  instructions
}`) as unknown as TypedDocumentString<UpdateProfileMutation, UpdateProfileMutationVariables>;
export const DeleteFileDocument = new TypedDocumentString(`
    mutation DeleteFile($id: ID!) {
  deleteFile(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteFileMutation, DeleteFileMutationVariables>;
export const ForkConversationDocument = new TypedDocumentString(`
    mutation ForkConversation($id: ID!, $messageId: ID!, $content: String) {
  forkConversation(id: $id, messageId: $messageId, content: $content) {
    conversation {
      ...ConversationFields
    }
    messages {
      ...MessageFields
    }
  }
}
    fragment ConversationFields on Conversation {
  projectId
  archived
  archivedAt
  titleStatus
  titleRevision
  id
  title
  model
  pinned
  updatedAt
}
fragment AttachmentFields on Attachment {
  id
  name
  mime
  size
  content
}
fragment MetaFields on MessageMeta {
  work {
    outcome
    steps {
      tool
      status
      durationMs
      cached
    }
  }
  pluginDraft
  pluginIds
  pluginsPaused
  imageGeneration {
    state
    prompt
    provider
    model
    width
    height
    startedAt
    durationMs
    error
  }
  fallbackFrom
  routeAttempts
  images {
    id
    url
    sourceUrl
    title
    attribution
    license
  }
  presentation {
    version
    data
  }
  skills {
    id
    name
    slug
    automatic
    resources
    revision
  }
  memoryJobId
  memoryIds
  provider
  searchProvider
  searchStatus
  citations {
    url
    startIndex
    endIndex
  }
  mode
  webSearch
  actualModel
  inputTokens
  outputTokens
  durationMs
  firstTokenMs
  finishReason
  contextTrimmed
  sources {
    url
    title
    snippet
    publisher
    date
  }
}
fragment MessageFields on Message {
  id
  role
  content
  status
  model
  createdAt
  versionCount
  attachments {
    ...AttachmentFields
  }
  meta {
    ...MetaFields
  }
}`) as unknown as TypedDocumentString<ForkConversationMutation, ForkConversationMutationVariables>;
export const RestoreResponseDocument = new TypedDocumentString(`
    mutation RestoreResponse($conversationId: ID!, $messageId: ID!, $versionId: ID!) {
  restoreResponse(
    conversationId: $conversationId
    messageId: $messageId
    versionId: $versionId
  ) {
    ...MessageFields
  }
}
    fragment AttachmentFields on Attachment {
  id
  name
  mime
  size
  content
}
fragment MetaFields on MessageMeta {
  work {
    outcome
    steps {
      tool
      status
      durationMs
      cached
    }
  }
  pluginDraft
  pluginIds
  pluginsPaused
  imageGeneration {
    state
    prompt
    provider
    model
    width
    height
    startedAt
    durationMs
    error
  }
  fallbackFrom
  routeAttempts
  images {
    id
    url
    sourceUrl
    title
    attribution
    license
  }
  presentation {
    version
    data
  }
  skills {
    id
    name
    slug
    automatic
    resources
    revision
  }
  memoryJobId
  memoryIds
  provider
  searchProvider
  searchStatus
  citations {
    url
    startIndex
    endIndex
  }
  mode
  webSearch
  actualModel
  inputTokens
  outputTokens
  durationMs
  firstTokenMs
  finishReason
  contextTrimmed
  sources {
    url
    title
    snippet
    publisher
    date
  }
}
fragment MessageFields on Message {
  id
  role
  content
  status
  model
  createdAt
  versionCount
  attachments {
    ...AttachmentFields
  }
  meta {
    ...MetaFields
  }
}`) as unknown as TypedDocumentString<RestoreResponseMutation, RestoreResponseMutationVariables>;
export const MemoryStateDocument = new TypedDocumentString(`
    query MemoryState {
  memory {
    automatic
    enabled
    items {
      ...MemoryFields
    }
  }
}
    fragment MemoryFields on Memory {
  origin
  id
  content
  category
  sourceMessageId
  createdAt
  updatedAt
}`) as unknown as TypedDocumentString<MemoryStateQuery, MemoryStateQueryVariables>;
export const SetMemoryEnabledDocument = new TypedDocumentString(`
    mutation SetMemoryEnabled($enabled: Boolean!) {
  setMemoryEnabled(enabled: $enabled)
}
    `) as unknown as TypedDocumentString<
  SetMemoryEnabledMutation,
  SetMemoryEnabledMutationVariables
>;
export const SaveMemoryDocument = new TypedDocumentString(`
    mutation SaveMemory($id: ID, $content: String!, $category: String!, $sourceMessageId: ID) {
  saveMemory(
    id: $id
    content: $content
    category: $category
    sourceMessageId: $sourceMessageId
  ) {
    ...MemoryFields
  }
}
    fragment MemoryFields on Memory {
  origin
  id
  content
  category
  sourceMessageId
  createdAt
  updatedAt
}`) as unknown as TypedDocumentString<SaveMemoryMutation, SaveMemoryMutationVariables>;
export const DeleteMemoryDocument = new TypedDocumentString(`
    mutation DeleteMemory($id: ID!) {
  deleteMemory(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteMemoryMutation, DeleteMemoryMutationVariables>;
export const ClearMemoryDocument = new TypedDocumentString(`
    mutation ClearMemory {
  clearMemory
}
    `) as unknown as TypedDocumentString<ClearMemoryMutation, ClearMemoryMutationVariables>;
export const SetAutomaticMemoryDocument = new TypedDocumentString(`
    mutation SetAutomaticMemory($automatic: Boolean!) {
  setAutomaticMemory(automatic: $automatic)
}
    `) as unknown as TypedDocumentString<
  SetAutomaticMemoryMutation,
  SetAutomaticMemoryMutationVariables
>;
export const MemoryJobDocument = new TypedDocumentString(`
    query MemoryJob($id: ID!) {
  memoryJob(id: $id) {
    id
    status
    changed
  }
}
    `) as unknown as TypedDocumentString<MemoryJobQuery, MemoryJobQueryVariables>;
export const ConversationTitlesDocument = new TypedDocumentString(`
    query ConversationTitles($ids: [ID!]!) {
  conversationTitles(ids: $ids) {
    ...ConversationFields
  }
}
    fragment ConversationFields on Conversation {
  projectId
  archived
  archivedAt
  titleStatus
  titleRevision
  id
  title
  model
  pinned
  updatedAt
}`) as unknown as TypedDocumentString<ConversationTitlesQuery, ConversationTitlesQueryVariables>;
export const AccountPreferencesDocument = new TypedDocumentString(`
    query AccountPreferences {
  accountPreferences {
    ...AccountPreferenceFields
  }
}
    fragment AccountPreferenceFields on AccountPreferences {
  theme
  textSize
  sendWithEnter
  defaultModel
  responseLanguage
}`) as unknown as TypedDocumentString<AccountPreferencesQuery, AccountPreferencesQueryVariables>;
export const SaveAccountPreferencesDocument = new TypedDocumentString(`
    mutation SaveAccountPreferences($input: AccountPreferencesInput!) {
  saveAccountPreferences(input: $input) {
    ...AccountPreferenceFields
  }
}
    fragment AccountPreferenceFields on AccountPreferences {
  theme
  textSize
  sendWithEnter
  defaultModel
  responseLanguage
}`) as unknown as TypedDocumentString<
  SaveAccountPreferencesMutation,
  SaveAccountPreferencesMutationVariables
>;
export const AccountStatsDocument = new TypedDocumentString(`
    query AccountStats {
  accountStats {
    conversations
    messages
    files
    fileBytes
    memories
  }
}
    `) as unknown as TypedDocumentString<AccountStatsQuery, AccountStatsQueryVariables>;
export const SearchConversationsDocument = new TypedDocumentString(`
    query SearchConversations($scope: String!, $text: String!, $pinned: Boolean!, $limit: Int!, $offset: Int!) {
  searchConversations(
    scope: $scope
    text: $text
    pinned: $pinned
    limit: $limit
    offset: $offset
  ) {
    results {
      conversation {
        ...ConversationFields
      }
      excerpt
      messageId
      openedAt
    }
    hasMore
  }
}
    fragment ConversationFields on Conversation {
  projectId
  archived
  archivedAt
  titleStatus
  titleRevision
  id
  title
  model
  pinned
  updatedAt
}`) as unknown as TypedDocumentString<SearchConversationsQuery, SearchConversationsQueryVariables>;
export const RecordConversationOpenedDocument = new TypedDocumentString(`
    mutation RecordConversationOpened($id: ID!) {
  recordConversationOpened(id: $id)
}
    `) as unknown as TypedDocumentString<
  RecordConversationOpenedMutation,
  RecordConversationOpenedMutationVariables
>;
export const ConversationHistoryStatsDocument = new TypedDocumentString(`
    query ConversationHistoryStats {
  conversationHistoryStats {
    active
    archived
    total
  }
}
    `) as unknown as TypedDocumentString<
  ConversationHistoryStatsQuery,
  ConversationHistoryStatsQueryVariables
>;
export const ManageConversationHistoryDocument = new TypedDocumentString(`
    mutation ManageConversationHistory($input: ConversationHistoryInput!) {
  manageConversationHistory(input: $input) {
    affected
    userId
  }
}
    `) as unknown as TypedDocumentString<
  ManageConversationHistoryMutation,
  ManageConversationHistoryMutationVariables
>;
export const ProjectsDocument = new TypedDocumentString(`
    query Projects {
  projects {
    ...ProjectSummary
  }
}
    fragment ProjectSummary on Project {
  id
  name
  description
  color
  revision
  createdAt
  updatedAt
  conversationCount
  fileCount
}`) as unknown as TypedDocumentString<ProjectsQuery, ProjectsQueryVariables>;
export const ProjectDocument = new TypedDocumentString(`
    query Project($id: ID!) {
  project(id: $id) {
    ...ProjectSummary
    instructions
    files {
      ...AttachmentFields
    }
  }
}
    fragment AttachmentFields on Attachment {
  id
  name
  mime
  size
  content
}
fragment ProjectSummary on Project {
  id
  name
  description
  color
  revision
  createdAt
  updatedAt
  conversationCount
  fileCount
}`) as unknown as TypedDocumentString<ProjectQuery, ProjectQueryVariables>;
export const ProjectConversationsDocument = new TypedDocumentString(`
    query ProjectConversations($id: ID!, $search: String!, $limit: Int!, $offset: Int!) {
  projectConversations(id: $id, search: $search, limit: $limit, offset: $offset) {
    ...ConversationFields
  }
}
    fragment ConversationFields on Conversation {
  projectId
  archived
  archivedAt
  titleStatus
  titleRevision
  id
  title
  model
  pinned
  updatedAt
}`) as unknown as TypedDocumentString<
  ProjectConversationsQuery,
  ProjectConversationsQueryVariables
>;
export const SaveProjectDocument = new TypedDocumentString(`
    mutation SaveProject($input: ProjectInput!) {
  saveProject(input: $input) {
    ...ProjectSummary
    instructions
    files {
      ...AttachmentFields
    }
  }
}
    fragment AttachmentFields on Attachment {
  id
  name
  mime
  size
  content
}
fragment ProjectSummary on Project {
  id
  name
  description
  color
  revision
  createdAt
  updatedAt
  conversationCount
  fileCount
}`) as unknown as TypedDocumentString<SaveProjectMutation, SaveProjectMutationVariables>;
export const DeleteProjectDocument = new TypedDocumentString(`
    mutation DeleteProject($id: ID!, $confirmation: String!) {
  deleteProject(id: $id, confirmation: $confirmation)
}
    `) as unknown as TypedDocumentString<DeleteProjectMutation, DeleteProjectMutationVariables>;
export const SetProjectFileDocument = new TypedDocumentString(`
    mutation SetProjectFile($projectId: ID!, $fileId: ID!, $linked: Boolean!) {
  setProjectFile(projectId: $projectId, fileId: $fileId, linked: $linked)
}
    `) as unknown as TypedDocumentString<SetProjectFileMutation, SetProjectFileMutationVariables>;
export const AssignConversationProjectDocument = new TypedDocumentString(`
    mutation AssignConversationProject($id: ID!, $projectId: ID) {
  assignConversationProject(id: $id, projectId: $projectId)
}
    `) as unknown as TypedDocumentString<
  AssignConversationProjectMutation,
  AssignConversationProjectMutationVariables
>;
export const SkillsDocument = new TypedDocumentString(`
    query Skills {
  skills {
    ...SkillSummary
  }
}
    fragment SkillSummary on Skill {
  id
  name
  slug
  description
  automatic
  resourceCount
  enabled
  revision
  createdAt
  updatedAt
}`) as unknown as TypedDocumentString<SkillsQuery, SkillsQueryVariables>;
export const SkillDocument = new TypedDocumentString(`
    query Skill($id: ID!) {
  skill(id: $id) {
    ...SkillSummary
    resources {
      path
      content
    }
    instructions
  }
}
    fragment SkillSummary on Skill {
  id
  name
  slug
  description
  automatic
  resourceCount
  enabled
  revision
  createdAt
  updatedAt
}`) as unknown as TypedDocumentString<SkillQuery, SkillQueryVariables>;
export const SkillTemplatesDocument = new TypedDocumentString(`
    query SkillTemplates {
  skillTemplates {
    ...SkillTemplateFields
  }
}
    fragment SkillTemplateFields on SkillTemplate {
  id
  name
  slug
  description
  instructions
}`) as unknown as TypedDocumentString<SkillTemplatesQuery, SkillTemplatesQueryVariables>;
export const SaveSkillDocument = new TypedDocumentString(`
    mutation SaveSkill($input: SkillInput!) {
  saveSkill(input: $input) {
    ...SkillSummary
    resources {
      path
      content
    }
    instructions
  }
}
    fragment SkillSummary on Skill {
  id
  name
  slug
  description
  automatic
  resourceCount
  enabled
  revision
  createdAt
  updatedAt
}`) as unknown as TypedDocumentString<SaveSkillMutation, SaveSkillMutationVariables>;
export const DeleteSkillDocument = new TypedDocumentString(`
    mutation DeleteSkill($id: ID!, $revision: Int!) {
  deleteSkill(id: $id, revision: $revision)
}
    `) as unknown as TypedDocumentString<DeleteSkillMutation, DeleteSkillMutationVariables>;
export const PreviewSkillImportDocument = new TypedDocumentString(`
    mutation PreviewSkillImport($filename: String!, $data: String!) {
  previewSkillImport(filename: $filename, data: $data) {
    draft {
      ...SkillTemplateFields
    }
    warnings
    resources {
      path
      content
    }
  }
}
    fragment SkillTemplateFields on SkillTemplate {
  id
  name
  slug
  description
  instructions
}`) as unknown as TypedDocumentString<
  PreviewSkillImportMutation,
  PreviewSkillImportMutationVariables
>;
export const LibraryDocument = new TypedDocumentString(`
    query Library($input: LibraryFilter!) {
  library(input: $input) {
    items {
      ...LibraryFileFields
    }
    hasMore
    cursor
  }
}
    fragment LibraryFileFields on LibraryFile {
  id
  name
  mime
  size
  createdAt
  origin
  starred
  revision
  references
  projects
}`) as unknown as TypedDocumentString<LibraryQuery, LibraryQueryVariables>;
export const LibraryFileDocument = new TypedDocumentString(`
    query LibraryFile($id: ID!, $sourceOffset: Int!) {
  libraryFile(id: $id, sourceOffset: $sourceOffset) {
    file {
      ...LibraryFileFields
    }
    sources {
      ...LibrarySourceFields
    }
    projects {
      id
      name
    }
    hasMoreSources
  }
}
    fragment LibraryFileFields on LibraryFile {
  id
  name
  mime
  size
  createdAt
  origin
  starred
  revision
  references
  projects
}
fragment LibrarySourceFields on LibrarySource {
  conversationId
  title
  messageId
  versionId
  role
  archived
  createdAt
}`) as unknown as TypedDocumentString<LibraryFileQuery, LibraryFileQueryVariables>;
export const LibraryStatsDocument = new TypedDocumentString(`
    query LibraryStats {
  libraryStats {
    count
    bytes
    generated
    images
    starred
    maxFiles
    maxBytes
  }
}
    `) as unknown as TypedDocumentString<LibraryStatsQuery, LibraryStatsQueryVariables>;
export const UpdateLibraryFileDocument = new TypedDocumentString(`
    mutation UpdateLibraryFile($input: LibraryPatch!) {
  updateLibraryFile(input: $input) {
    ...LibraryFileFields
  }
}
    fragment LibraryFileFields on LibraryFile {
  id
  name
  mime
  size
  createdAt
  origin
  starred
  revision
  references
  projects
}`) as unknown as TypedDocumentString<
  UpdateLibraryFileMutation,
  UpdateLibraryFileMutationVariables
>;
export const SkillPackageDocument = new TypedDocumentString(`
    query SkillPackage($id: ID!, $revision: Int!) {
  skillPackage(id: $id, revision: $revision) {
    filename
    data
  }
}
    `) as unknown as TypedDocumentString<SkillPackageQuery, SkillPackageQueryVariables>;
export const LibraryFoldersDocument = new TypedDocumentString(`
    query LibraryFolders {
  libraryFolders {
    id
    name
    revision
    createdAt
    count
  }
}
    `) as unknown as TypedDocumentString<LibraryFoldersQuery, LibraryFoldersQueryVariables>;
export const SaveLibraryFolderDocument = new TypedDocumentString(`
    mutation SaveLibraryFolder($id: ID!, $name: String!, $revision: Int!) {
  saveLibraryFolder(id: $id, name: $name, revision: $revision) {
    id
    name
    revision
    createdAt
    count
  }
}
    `) as unknown as TypedDocumentString<
  SaveLibraryFolderMutation,
  SaveLibraryFolderMutationVariables
>;
export const DeleteLibraryFolderDocument = new TypedDocumentString(`
    mutation DeleteLibraryFolder($id: ID!, $revision: Int!) {
  deleteLibraryFolder(id: $id, revision: $revision)
}
    `) as unknown as TypedDocumentString<
  DeleteLibraryFolderMutation,
  DeleteLibraryFolderMutationVariables
>;
export const MoveLibraryFileDocument = new TypedDocumentString(`
    mutation MoveLibraryFile($id: ID!, $folderId: ID!, $revision: Int!) {
  moveLibraryFile(id: $id, folderId: $folderId, revision: $revision) {
    ...LibraryFileFields
  }
}
    fragment LibraryFileFields on LibraryFile {
  id
  name
  mime
  size
  createdAt
  origin
  starred
  revision
  references
  projects
}`) as unknown as TypedDocumentString<MoveLibraryFileMutation, MoveLibraryFileMutationVariables>;
