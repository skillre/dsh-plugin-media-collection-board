/**
 * Single source of truth for the Host↔Client action surface.
 *
 * Both `src/transport.ts` (Host dispatch) and `src/client/api.ts` (browser
 * caller) are typed against this map, so a new action cannot be added on one
 * side only without a type error.
 */

import type {
  AdoptSuggestionRequest,
  AdoptSuggestionResponse,
  BindConversationWorkspaceRequest,
  BindConversationWorkspaceResponse,
  CancelTaskRequest,
  ClearCredentialRequest,
  ConfirmImportRequest,
  ConfirmImportResponse,
  ConversationContextRequest,
  ConversationContextResponse,
  ConversationDestinationRequest,
  ConversationDestinationResponse,
  CreateCategoryRequest,
  Creator,
  DeleteEntryResponse,
  DeleteCategoryRequest,
  DismissSuggestionRequest,
  EntryDetail,
  EntrySummary,
  GetConversationLinkRequest,
  GetConversationLinkResponse,
  HealthSnapshot,
  ImportPreviewRequest,
  LinkConversationRequest,
  LinkConversationResponse,
  MaintenanceState,
  MergeCategoriesRequest,
  MergeCategoriesResponse,
  PreviewImportResponse,
  PrepareConversationWorkspaceRequest,
  PrepareConversationWorkspaceResponse,
  ProviderStatus,
  RefreshEntryRequest,
  RefreshEntryResponse,
  RegenerateEntryTagsRequest,
  RegenerateSuggestionRequest,
  RemoveEntryTagRequest,
  RestoreEntryTagRequest,
  RenameCategoryRequest,
  ReorderCreatorsRequest,
  ReorderCategoriesRequest,
  RetryTaskStepRequest,
  SearchRequest,
  SearchResponse,
  SetCredentialRequest,
  SettingsView,
  TaskRecord,
  Category,
  DismissMigrationRequest,
  UpdateEntryRequest,
  UpdateEntryTagsResponse,
  UpdateSettingsRequest,
} from './types.js'

export interface DeleteEntryRequest {
  id: string
}

export interface UpdateEntryResponse {
  entry: EntrySummary
}

export interface CreateCategoryResponse {
  category: Category
}

export interface RenameCategoryResponse {
  category: Category
}

export interface ReorderCategoriesResponse {
  categories: Category[]
}

export interface DeleteCategoryResponse {
  deletedCategoryId: string
  movedEntryIds: string[]
  /** When deleting into an existing same-name category, the surviving target. */
  targetCategoryId?: string
}

export interface ReorderCreatorsResponse {
  creators: Creator[]
}

export interface DismissSuggestionResponse {
  entry: EntrySummary
}

export interface RegenerateSuggestionResponse {
  entry: EntrySummary
}

export interface RegeneratePresentationResponse {
  entry: EntrySummary
}

export interface RetryTaskStepResponse {
  task: TaskRecord
}

export interface CancelTaskResponse {
  task: TaskRecord
}

export interface TestProviderResponse {
  provider: ProviderStatus
  health: HealthSnapshot
}

export interface CredentialMutationResponse {
  credentialRefs: string[]
  health: HealthSnapshot
}

export interface RefreshHealthRequest {
  check?: 'all' | 'collection' | 'transcription'
}

export interface RefreshHealthResponse {
  health: HealthSnapshot
}

export interface CleanupTempResponse {
  health: HealthSnapshot
  maintenance: MaintenanceState
}

export interface ListConversationsResponse {
  conversations: import('./types.js').ConversationLink[]
}

export interface GetEntryResult {
  detail: EntryDetail | null
}

/** action -> { payload, result } */
export interface CollectionActionMap {
  snapshot: { payload: undefined; result: import('./types.js').LibrarySnapshot }
  getEntry: { payload: { id: string }; result: GetEntryResult }
  search: { payload: SearchRequest; result: SearchResponse }
  previewImport: { payload: ImportPreviewRequest; result: PreviewImportResponse }
  confirmImport: { payload: ConfirmImportRequest; result: ConfirmImportResponse }
  updateEntry: { payload: UpdateEntryRequest; result: UpdateEntryResponse }
  createCategory: { payload: CreateCategoryRequest; result: CreateCategoryResponse }
  renameCategory: { payload: RenameCategoryRequest; result: RenameCategoryResponse }
  reorderCategories: { payload: ReorderCategoriesRequest; result: ReorderCategoriesResponse }
  deleteCategory: { payload: DeleteCategoryRequest; result: DeleteCategoryResponse }
  mergeCategories: { payload: MergeCategoriesRequest; result: MergeCategoriesResponse }
  reorderCreators: { payload: ReorderCreatorsRequest; result: ReorderCreatorsResponse }
  adoptSuggestion: { payload: AdoptSuggestionRequest; result: AdoptSuggestionResponse }
  dismissSuggestion: { payload: DismissSuggestionRequest; result: DismissSuggestionResponse }
  regenerateSuggestion: { payload: RegenerateSuggestionRequest; result: RegenerateSuggestionResponse }
  regeneratePresentation: { payload: { id: string }; result: RegeneratePresentationResponse }
  removeEntryTag: { payload: RemoveEntryTagRequest; result: UpdateEntryTagsResponse }
  restoreEntryTag: { payload: RestoreEntryTagRequest; result: UpdateEntryTagsResponse }
  regenerateEntryTags: { payload: RegenerateEntryTagsRequest; result: UpdateEntryTagsResponse }
  dismissMigration: { payload: DismissMigrationRequest; result: { dismissed: boolean } }
  refreshEntry: { payload: RefreshEntryRequest; result: RefreshEntryResponse }
  deleteEntry: { payload: DeleteEntryRequest; result: DeleteEntryResponse }
  retryTaskStep: { payload: RetryTaskStepRequest; result: RetryTaskStepResponse }
  cancelTask: { payload: CancelTaskRequest; result: CancelTaskResponse }
  updateSettings: { payload: UpdateSettingsRequest; result: SettingsView }
  setCredential: { payload: SetCredentialRequest; result: CredentialMutationResponse }
  clearCredential: { payload: ClearCredentialRequest; result: CredentialMutationResponse }
  testProvider: { payload: { providerId: string }; result: TestProviderResponse }
  refreshHealth: { payload: RefreshHealthRequest; result: RefreshHealthResponse }
  cleanupTemp: { payload: undefined; result: CleanupTempResponse }
  linkConversation: { payload: LinkConversationRequest; result: LinkConversationResponse }
  conversationContext: { payload: ConversationContextRequest; result: ConversationContextResponse }
  listConversations: { payload: undefined; result: ListConversationsResponse }
  getConversationLink: { payload: GetConversationLinkRequest; result: GetConversationLinkResponse }
  bindConversationWorkspace: { payload: BindConversationWorkspaceRequest; result: BindConversationWorkspaceResponse }
  clearConversationWorkspace: { payload: undefined; result: BindConversationWorkspaceResponse }
  conversationDestination: { payload: ConversationDestinationRequest; result: ConversationDestinationResponse }
  prepareConversationWorkspace: { payload: PrepareConversationWorkspaceRequest; result: PrepareConversationWorkspaceResponse }
}

export type CollectionAction = keyof CollectionActionMap
export type CollectionPayload<A extends CollectionAction> = CollectionActionMap[A]['payload']
export type CollectionResult<A extends CollectionAction> = CollectionActionMap[A]['result']

export const COLLECTION_ACTIONS: readonly CollectionAction[] = [
  'snapshot',
  'getEntry',
  'search',
  'previewImport',
  'confirmImport',
  'updateEntry',
  'createCategory',
  'renameCategory',
  'reorderCategories',
  'deleteCategory',
  'mergeCategories',
  'reorderCreators',
  'adoptSuggestion',
  'dismissSuggestion',
  'regenerateSuggestion',
  'regeneratePresentation',
  'removeEntryTag',
  'restoreEntryTag',
  'regenerateEntryTags',
  'dismissMigration',
  'refreshEntry',
  'deleteEntry',
  'retryTaskStep',
  'cancelTask',
  'updateSettings',
  'setCredential',
  'clearCredential',
  'testProvider',
  'refreshHealth',
  'cleanupTemp',
  'linkConversation',
  'conversationContext',
  'listConversations',
  'getConversationLink',
  'bindConversationWorkspace',
  'clearConversationWorkspace',
  'conversationDestination',
  'prepareConversationWorkspace',
] as const

/** Wire error codes. All carry the plugin prefix so a Client can switch on them. */
export type CollectionErrorCode =
  | 'media-collection/invalid-request'
  | 'media-collection/not-found'
  | 'media-collection/conflict'
  | 'media-collection/unsupported'
  | 'media-collection/unrecognized'
  | 'media-collection/provider-unavailable'
  | 'media-collection/auth-required'
  | 'media-collection/rate-limited'
  | 'media-collection/quota-exceeded'
  | 'media-collection/network'
  | 'media-collection/dependency-missing'
  | 'media-collection/parse-failed'
  | 'media-collection/content-unavailable'
  | 'media-collection/internal'

export function errorCategoryToCode(category: string): CollectionErrorCode {
  switch (category) {
    case 'invalid-request':
      return 'media-collection/invalid-request'
    case 'not-found':
      return 'media-collection/not-found'
    case 'conflict':
      return 'media-collection/conflict'
    case 'unsupported':
      return 'media-collection/unsupported'
    case 'unrecognized':
      return 'media-collection/unrecognized'
    case 'provider-unavailable':
    case 'model-unavailable':
      return 'media-collection/provider-unavailable'
    case 'auth-required':
      return 'media-collection/auth-required'
    case 'rate-limited':
      return 'media-collection/rate-limited'
    case 'quota-exceeded':
      return 'media-collection/quota-exceeded'
    case 'network':
      return 'media-collection/network'
    case 'dependency-missing':
      return 'media-collection/dependency-missing'
    case 'parse-failed':
      return 'media-collection/parse-failed'
    case 'content-unavailable':
      return 'media-collection/content-unavailable'
    default:
      return 'media-collection/internal'
  }
}
