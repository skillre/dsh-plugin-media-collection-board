/**
 * Shared domain and wire types for the Media Collection Board.
 *
 * This file is imported by both the Host build (tsconfig.build.json) and the
 * bundled Client build (tsconfig.client.json), so it must stay free of Node or
 * browser-only imports. Everything here is plain JSON.
 */

/** Package-owned stable identity used by slots, tools and records. */
export const PLUGIN_ID = 'skillre-media-collection-board'
export const PANEL_ID = 'media-collection-board'
export const ENDPOINT = 'media-collection'
export const ROUTE_PATH = `/api/${ENDPOINT}`
export const LIBRARY_SCHEMA_VERSION = 5
/** Every credential reference this plugin owns starts with this valid POSIX prefix. */
export const CREDENTIAL_PREFIX = 'MEDIA_COLLECTION_BOARD_'
/** Pre-fix prefix. The ':' can never be part of a DSH CredentialRef. */
export const LEGACY_CREDENTIAL_PREFIX = 'media-collection-board:'
/** DSH CredentialRef grammar: an environment-variable-shaped POSIX identifier. */
export const CREDENTIAL_REF_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/

export function isValidCredentialRef(value: string): boolean {
  return CREDENTIAL_REF_NAME_PATTERN.test(value)
}

function credentialRefSuffix(value: string): string {
  return value
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase()
}

/** Derive a valid plugin-owned reference name from a provider id. */
export function credentialRefForId(id: string): string {
  return `${CREDENTIAL_PREFIX}${credentialRefSuffix(id) || 'DEFAULT'}`
}

/** Map a pre-fix `media-collection-board:*` reference to its valid successor. */
export function migrateLegacyCredentialRef(ref: string): string | undefined {
  if (!ref.startsWith(LEGACY_CREDENTIAL_PREFIX)) return undefined
  const tail = ref.slice(LEGACY_CREDENTIAL_PREFIX.length)
  return `${CREDENTIAL_PREFIX}${credentialRefSuffix(tail) || 'DEFAULT'}`
}

/** True only for a valid DSH reference that belongs to this plugin's namespace. */
export function isManagedCredentialRef(value: string): boolean {
  return value.startsWith(CREDENTIAL_PREFIX) && isValidCredentialRef(value)
}

// ---------------------------------------------------------------------------
// States and error categories
// ---------------------------------------------------------------------------

export type PlatformId = string

export type TranscriptState = 'queued' | 'running' | 'ready' | 'unavailable' | 'failed'
export type CommentsState = 'queued' | 'running' | 'ready' | 'empty' | 'unsupported' | 'unconfigured' | 'failed'
export type EntryInfoState = 'saved' | 'ready' | 'failed'
export type TaskState = 'queued' | 'running' | 'succeeded' | 'partial' | 'failed' | 'cancelled'
export type TaskStepKey = 'fetch-info' | 'media' | 'transcribe' | 'comments' | 'suggest' | 'tags'
export type TaskStepState = 'queued' | 'running' | 'done' | 'failed' | 'skipped' | 'unavailable' | 'cancelled'

/** Unified error categories from the design (section 9.2). */
export type ErrorCategory =
  | 'unrecognized'
  | 'invalid-request'
  | 'unsupported'
  | 'auth-required'
  | 'rate-limited'
  | 'quota-exceeded'
  | 'network'
  | 'content-unavailable'
  | 'parse-failed'
  | 'dependency-missing'
  | 'provider-unavailable'
  | 'model-unavailable'
  | 'not-found'
  | 'conflict'
  | 'internal'

/** Where the user can go next from a failure. */
export type NextAction =
  | 'retry'
  | 'settings-collection'
  | 'settings-transcription'
  | 'settings-models'
  | 'settings-environment'
  | 'open-dsh-models'
  | 'add-content'
  | 'none'

/** Human-readable failure with a concrete next step. Raw detail stays in `technical`. */
export interface Failure {
  category: ErrorCategory
  /** Short plain-language explanation (no raw stack). */
  message: string
  /** What the user can do. */
  hint?: string
  retryable: boolean
  nextAction?: NextAction
  /** Technical detail for troubleshooting only; never a credential. */
  technical?: string
  at: string
}

// ---------------------------------------------------------------------------
// Domain records
// ---------------------------------------------------------------------------

export interface Creator {
  id: string
  platform: PlatformId
  platformId: string
  name: string
  avatarUrl?: string
  profileUrl?: string
  order: number
  createdAt: string
  updatedAt: string
}

export interface Category {
  id: string
  name: string
  order: number
  createdAt: string
  updatedAt: string
}

export interface Tag {
  id: string
  name: string
  /** Display name lower-cased with all whitespace removed; global unique key. */
  key: string
  createdAt: string
  updatedAt: string
}

export type TagOriginKind = 'caption' | 'ai'

export interface TagOrigin {
  kind: TagOriginKind
  /** Original hashtag token or the model's display name. */
  rawText?: string
  /** Fingerprint of the caption (caption origin) or transcript version marker. */
  contentFingerprint?: string
  transcriptId?: string
  transcriptVersion?: number
  evidence?: string
  provider?: string
  model?: string
  modelLabel?: string
  reasoningEffort?: string
  generatedAt?: string
  truncated?: boolean
}

export interface EntryTagBinding {
  tagId: string
  origins: TagOrigin[]
  firstAddedAt: string
  updatedAt: string
}

/** A tag the user removed from this entry; kept out of current bindings and stats. */
export interface RemovedTag {
  tagId: string
  origins: TagOrigin[]
  removedAt: string
}

export type TaggingStatus =
  | 'waiting-transcript'
  | 'blocked-transcript'
  | 'queued'
  | 'running'
  | 'ready'
  | 'empty'
  | 'failed'
  | 'stale'
  | 'unavailable'

export interface TaggingState {
  status: TaggingStatus
  reason?: 'disabled' | 'model-unavailable' | 'transcript-unavailable' | 'transcript-failed'
  transcriptId?: string
  transcriptVersion?: number
  /** Number of valid tags the model returned for the latest run (even if later removed). */
  generatedCount?: number
  generatedAt?: string
  provider?: string
  model?: string
  modelLabel?: string
  reasoningEffort?: string
  truncated?: boolean
  error?: Failure
  updatedAt?: string
}

export interface TranscriptParagraph {
  text: string
  /** Only present when the source really supplied a timestamp. */
  startSeconds?: number
}

export type TranscriptSource = 'platform-subtitle' | 'speech-transcription'

/** Where an automatically generated hotword came from. */
export type HotwordSource = 'metadata' | 'creator' | 'library' | 'llm'

export interface HotwordPlanTerm {
  term: string
  weight: number
  source: HotwordSource
}

/** Read-only record of the automatic hotwords sent to the ASR provider. */
export interface TranscriptHotwordSnapshot {
  engine: string
  count: number
  terms: HotwordPlanTerm[]
  generatedBy: 'rules' | 'rules+llm'
  createdAt: string
}

export interface TranscriptView {
  id: string
  text: string
  paragraphs: TranscriptParagraph[]
  source: TranscriptSource
  providerLabel: string
  model?: string
  /** Provider id and kind that produced this transcript (optional for legacy rows). */
  providerId?: string
  providerKind?: string
  createdAt: string
  version: number
  state: TranscriptState
  error?: Failure
  /** Audio seconds billed/processed by the provider, used only for free-quota estimates. */
  audioSeconds?: number
  /** Present on Tencent transcripts: read-only snapshot of automatic hotwords used. */
  hotwordPlan?: TranscriptHotwordSnapshot
}

export type CommentSortBasis = 'likes' | 'platform-hot' | 'unknown'

export interface CommentItem {
  rank: number
  text: string
  author?: string
  likesText?: string
  repliesText?: string
  publishedAt?: string
  pinned?: boolean
}

export interface CommentSnapshot {
  id: string
  collectedAt: string
  sortBasis: CommentSortBasis
  /** Shown verbatim next to the snapshot: 按点赞数排序 / 按平台热门排序. */
  sortLabel: string
  providerId: string
  providerLabel: string
  items: CommentItem[]
  totalVisible: number
  note?: string
}

export type SuggestionKind = 'existing' | 'new' | 'none' | 'multiple'
export type SuggestionStatus = 'generating' | 'ready' | 'stale' | 'adopted' | 'dismissed' | 'none' | 'failed'
/** Material the classifier actually used. Caption is the fallback when no transcript exists. */
export type SuggestionBasis = 'transcript' | 'caption'

/** One actionable category inside a suggestion candidate. */
export interface SuggestionCandidateItem {
  kind: 'existing' | 'new'
  /** For `existing`: the category name as it existed when suggested. */
  categoryName?: string
  /** For `existing`: stable category id when it still exists. */
  categoryId?: string
  /** For `new`: proposed name. */
  name?: string
}

export interface SuggestionCandidate {
  kind: SuggestionKind
  /** For `existing`: the category name as it existed when suggested. */
  categoryName?: string
  /** For `existing`: stable category id when it still exists. */
  categoryId?: string
  /** For `new`: proposed name. */
  name?: string
  /** For `multiple`: 2+ proposed categories in relevance order (max 3). */
  items?: SuggestionCandidateItem[]
}

export interface CategorySuggestion {
  id: string
  entryId: string
  transcriptId: string
  transcriptVersion: number
  createdAt: string
  status: SuggestionStatus
  candidate?: SuggestionCandidate
  provider: string
  model: string
  modelLabel: string
  reasoningEffort?: string
  /** Omitted on records written before caption fallback existed; treat as transcript. */
  basis?: SuggestionBasis
  /** True when the model was only given the leading part of a long transcript. */
  transcriptTruncated?: boolean
  error?: Failure
}

export type CategorySource = 'uncategorized' | 'adopted' | 'manual'

export type PresentationStatus = 'generating' | 'ready' | 'failed' | 'stale'

/**
 * Derived display text for a platform caption.
 *
 * `Entry.title` is the platform's original caption and stays untouched. The
 * fields here are a short headline, an optional one/two sentence summary, and
 * the provenance needed to ignore stale or failed output. They are never the
 * source of truth: the original caption is always displayed separately.
 */
export interface EntryPresentation {
  id: string
  entryId: string
  /** Fingerprint of the caption this result was generated from. */
  sourceFingerprint: string
  status: PresentationStatus
  createdAt: string
  /** Short display title (AI output). Absent while generating or after failure. */
  headline?: string
  /** One or two sentences derived from the caption only. */
  summary?: string
  provider: string
  model: string
  modelLabel: string
  reasoningEffort?: string
  generatedAt?: string
  /** True when the caption exceeded the model input budget and was truncated. */
  sourceTruncated?: boolean
  error?: Failure
}

export interface EntryStatus {
  info: EntryInfoState
  transcript: TranscriptState
  comments: CommentsState
}

export interface Entry {
  id: string
  platform: PlatformId
  /** Platform-native video id, once known. */
  videoId?: string
  /** The normalized URL the user imported. */
  url: string
  /** Dedupe key: `video:<platform>:<videoId>` once resolved, else `url:<normalized>`. */
  canonicalKey: string
  title?: string
  coverUrl?: string
  authorName?: string
  creatorId?: string
  durationSeconds?: number
  publishedAt?: string
  collectedAt: string
  updatedAt: string
  /** Global categories this entry belongs to; empty means the system "未归类" group. */
  categoryIds: string[]
  categorySource: CategorySource
  /** Current effective tag bindings; removed tags live in `removedTags`. */
  tags?: EntryTagBinding[]
  removedTags?: RemovedTag[]
  tagState?: TaggingState
  starred: boolean
  note: string
  status: EntryStatus
  transcript?: TranscriptView
  /** Newest last. Older snapshots are kept untouched. */
  commentSnapshots: CommentSnapshot[]
  suggestion?: CategorySuggestion
  /** Derived short title / summary. Never replaces `title`. */
  presentation?: EntryPresentation
  sourceStatus: 'saved' | 'resolved' | 'unavailable'
  importSource: 'single' | 'creator'
  importNote?: string
  lastRefreshAt?: string
  lastTaskId?: string
  /** Resolved playable media address (never a saved file). Internal to the pipeline. */
  mediaUrl?: string
}

/** Light projection sent to the board; heavy transcript/comment text stays in `getEntry`. */
export interface EntrySummary {
  id: string
  platform: PlatformId
  videoId?: string
  url: string
  title?: string
  coverUrl?: string
  authorName?: string
  creatorId?: string
  durationSeconds?: number
  publishedAt?: string
  collectedAt: string
  updatedAt: string
  categoryIds: string[]
  categorySource: CategorySource
  tags: EntryTagSummary[]
  tagState?: TaggingState
  starred: boolean
  hasNote: boolean
  noteLength: number
  notePreview?: string
  status: EntryStatus
  transcriptSource?: TranscriptSource
  transcriptProviderLabel?: string
  transcriptExcerpt?: string
  suggestion?: CategorySuggestion
  presentation?: EntryPresentation
  latestCommentAt?: string
  commentCount?: number
  sourceStatus: 'saved' | 'resolved' | 'unavailable'
  importSource: 'single' | 'creator'
  lastTaskId?: string
  lastRefreshAt?: string
}

export interface EntryTagSummary {
  tagId: string
  origins: TagOriginKind[]
}

export interface EntryDetail {
  entry: Entry
  creator?: Creator
  /** Categories the entry currently belongs to, in its own assignment order. */
  categories: Category[]
  tasks: TaskRecord[]
  conversations: ConversationLink[]
}

export interface TaskStep {
  key: TaskStepKey
  label: string
  state: TaskStepState
  startedAt?: string
  finishedAt?: string
  attempts: number
  error?: Failure
  /** Short progress note, e.g. "第 2/3 段转写完成". */
  detail?: string
}

export interface TaskRecord {
  id: string
  entryId: string
  kind: 'import' | 'refresh'
  state: TaskState
  steps: TaskStep[]
  createdAt: string
  updatedAt: string
  finishedAt?: string
  /** Idempotency key from the confirming request. */
  requestKey?: string
  error?: Failure
}

export type ConversationScope =
  | { kind: 'entry'; entryId: string }
  | { kind: 'collection'; scope: CollectionScope }

/** A path snapshot captured when a conversation was created. */
export interface ConversationWorkDirectory {
  root: string
  /** POSIX-style path relative to the bound root, e.g. 收藏看板/来源/douyin/... */
  relativePath: string
}

export interface ConversationWorkspaceBinding {
  root: string
  boundAt: string
}

/** Plugin-owned mapping from a logical directory node to one bound root. */
export interface ConversationDirectoryRecord {
  root: string
  nodeKey: string
  relativePath: string
  displayTitle: string
  /** Current DSH workspace id, when the plugin knows one. */
  workspaceId?: string
  /** True once a DSH workspace existed for this directory; lets us respect later deletion. */
  workspaceSeen: boolean
  createdAt: string
  updatedAt: string
}

/** One-shot proof that a new conversation was prepared by this Host. */
export interface ConversationPreparation {
  id: string
  scope: ConversationScope
  title: string
  root: string
  relativePath: string
  cwd: string
  /** Set when the conversation should be created inside an attached workspace. */
  workspaceId?: string
  mode: 'workspace' | 'cwd'
  createdAt: string
  expiresAt: string
  consumedAt?: string
  consumedBySessionId?: string
}

/** The tree node that scopes "问这份收藏" — never the search/filter set. */
export interface CollectionScope {
  kind: 'all' | 'uncategorized' | 'channel' | 'creator' | 'category' | 'tag'
  platform?: string
  creatorId?: string
  categoryId?: string
  /** For kind='tag': selected tags and how they combine. */
  tagIds?: string[]
  tagMatch?: 'any' | 'all'
  /** For kind='tag': the underlying library scope (defaults to all). */
  range?: CollectionScope
}

export interface ConversationLink {
  id: string
  sessionId: string
  scope: ConversationScope
  title: string
  createdAt: string
  lastOpenedAt: string
  /** Present on conversations created after the working-directory feature. */
  workDirectory?: ConversationWorkDirectory
}

// ---------------------------------------------------------------------------
// Settings and health
// ---------------------------------------------------------------------------

export type TranscriptionProviderKind = 'siliconflow' | 'openai-compatible' | 'tencent-asr'

/**
 * Tencent Cloud recording-file recognition engines that belong to the
 * general (free-quota eligible) billing category. Big-model engines such as
 * 16k_zh_en / 16k_zh_en_2.0 are intentionally excluded: they have no free quota.
 */
export const TENCENT_TRANSCRIPTION_ENGINES = ['16k_zh', '16k_zh-PY'] as const
export type TencentTranscriptionEngine = (typeof TENCENT_TRANSCRIPTION_ENGINES)[number]
/** Tencent Cloud's monthly free allowance for general recording-file ASR. */
export const TENCENT_FREE_MONTHLY_SECONDS = 10 * 60 * 60

export interface TranscriptionProviderConfig {
  id: string
  kind: TranscriptionProviderKind
  label: string
  enabled: boolean
  baseUrl: string
  model: string
  language?: string
  /** Name of a DSH credential reference; never the secret value. */
  credentialRef: string
  timeoutMs?: number
}

/** One entry in the per-profile automatic ASR vocabulary memory. */
export interface AsrVocabularyTerm {
  term: string
  normalized: string
  sources: Array<'title' | 'hashtag' | 'author' | 'note' | 'creator' | 'library' | 'llm'>
  seenCount: number
  /** Most recent creators whose trusted text contained this term (max 8). */
  creatorIds?: string[]
  injected: number
  hits: number
  firstSeenAt: string
  lastSeenAt: string
  lastInjectedAt?: string
}

export interface ExternalCollectionConfig {
  enabled: boolean
  label?: string
  baseUrl: string
  credentialRef?: string
  timeoutMs?: number
}

export interface SuggestionModelSetting {
  mode: 'follow-default' | 'custom'
  provider?: string
  model?: string
  reasoningEffort?: string
}

export interface Settings {
  autoSuggest: boolean
  /** Auto-generate AI content tags once a transcript is ready. */
  autoTag: boolean
  /** Auto-extract a short headline + summary for long platform captions. */
  autoPresentation: boolean
  suggestionModel: SuggestionModelSetting
  transcription: {
    providers: TranscriptionProviderConfig[]
  }
  collection: {
    external?: ExternalCollectionConfig
  }
  /** Reserved; temporary media is always cleaned automatically in v1. */
  tempMedia: {
    autoCleanup: true
  }
  /** User-selected root for collection conversation working directories. */
  conversationWorkspace?: ConversationWorkspaceBinding
}

export interface MaintenanceState {
  lastCleanupAt?: string
  leftoverCount: number
  lastCleanupError?: string
}

export type CapabilityId =
  | 'video-info'
  | 'temp-media'
  | 'transcribe'
  | 'creator-videos'
  | 'platform-subtitles'
  | 'top-comments'

export type CapabilityState = 'ready' | 'unconfigured' | 'unavailable' | 'unsupported'

export interface CapabilityLine {
  id: CapabilityId
  label: string
  state: CapabilityState
  providerLabel: string
  reason?: string
}

export interface ChannelCapabilityView {
  platform: PlatformId
  label: string
  providerId: string
  providerLabel: string
  lines: CapabilityLine[]
}

export interface ProviderStatus {
  id: string
  label: string
  kind: string
  /** Sufficient configuration + dependency is present. */
  configured: boolean
  /** Last observed health, checked lazily or by "重新检测". */
  status: 'ready' | 'unconfigured' | 'auth-failed' | 'unreachable' | 'missing-dependency' | 'unchecked'
  message?: string
  credentialRef?: string
  credentialResolvable?: boolean
  lastCheckedAt?: string
  /** Local monthly estimate for Tencent's free recording-file allowance. */
  freeQuotaEstimate?: { month: string; seconds: number; freeSeconds: number }
}

export interface HealthCheckItem {
  id: string
  label: string
  status: 'ok' | 'needs-action' | 'unchecked'
  message: string
  action?: NextAction
  /** Short install hint; never executed automatically. */
  command?: string
}

export interface HealthSnapshot {
  checkedAt: string
  items: HealthCheckItem[]
  ffmpeg: { status: 'ok' | 'missing' | 'broken' | 'unchecked'; version?: string }
  tempDir: { status: 'ok' | 'error'; path: string }
  builtinDouyin: { status: 'ok' | 'degraded' | 'unchecked'; message: string; lastCheckedAt?: string }
  transcription: ProviderStatus[]
  model: { status: 'ready' | 'none'; label?: string; defaultLabel?: string }
  lastCleanupAt?: string
  leftoverCount: number
}

export interface ModelOption {
  provider: string
  model: string
  label: string
  providerLabel: string
  reasoningEffort?: string
}

export interface ModelCatalogView {
  defaultLabel?: string
  options: ModelOption[]
  failures: { label: string; message: string }[]
}

export interface SettingsView {
  settings: Settings
  health: HealthSnapshot
  capabilities: ChannelCapabilityView[]
  models: ModelCatalogView
  credentialRefs: string[]
  dataDir: string
  maintenance: MaintenanceState
}

// ---------------------------------------------------------------------------
// Import, search, snapshot
// ---------------------------------------------------------------------------

export type LinkKind = 'video' | 'creator' | 'unsupported'

export interface RawLinkCandidate {
  url: string
  kind: LinkKind
  platform?: PlatformId
  videoId?: string
  creatorIdOnPlatform?: string
  reason?: string
}

export interface ImportCandidate {
  url: string
  kind: 'video' | 'creator'
  platform?: PlatformId
  videoId?: string
  /** Creator `sec_uid` when a short link resolved to a creator homepage. */
  creatorIdOnPlatform?: string
  alreadySaved: boolean
  savedEntryId?: string
  title?: string
  coverUrl?: string
  authorName?: string
  durationSeconds?: number
  publishedAt?: string
  previewState: 'resolved' | 'link-only' | 'unavailable'
  reason?: string
  canSaveOnly: boolean
  /** Effective availability when this candidate is imported. */
  capabilities: {
    transcript: boolean
    comments: boolean
  }
}

export interface PreviewImportResponse {
  candidates: ImportCandidate[]
  needsChoice: boolean
  message?: string
  /** Links that were recognized as URLs but are not importable (with reasons). */
  unsupported?: { url: string; reason: string }[]
}

export interface ImportPick {
  url: string
  kind: 'video' | 'creator'
  videoId?: string
  title?: string
  authorName?: string
}

export interface ConfirmImportRequest {
  picks: ImportPick[]
  note?: string
  requestId?: string
  saveOnly?: boolean
}

export interface ConfirmImportResponse {
  entries: EntrySummary[]
  createdIds: string[]
  existingIds: string[]
  taskIds: string[]
}

export type StatusFilter = 'ready' | 'processing' | 'incomplete'

export interface EntryFilters {
  status?: StatusFilter
  starred?: boolean
  hasNote?: boolean
  publishedFrom?: string
  publishedTo?: string
  collectedFrom?: string
  collectedTo?: string
}

export type SortKey = 'collected-desc' | 'published-desc' | 'published-asc' | 'title-asc'

export type SearchField = 'title' | 'summary' | 'creator' | 'category' | 'tag' | 'transcript' | 'note' | 'comments'

export interface SearchMatch {
  field: SearchField
  snippet: string
  /** For transcript matches: index into `paragraphs`. */
  paragraphIndex?: number
  /** For comment matches: 1-based rank in the latest snapshot. */
  commentRank?: number
}

export interface SearchResultItem {
  entryId: string
  title: string
  path: string[]
  matches: SearchMatch[]
}

export interface SearchRequest {
  query: string
  scope: CollectionScope
  filters?: EntryFilters
}

export interface SearchResponse {
  query: string
  scope: CollectionScope
  items: SearchResultItem[]
  total: number
}

export interface Counts {
  all: number
  uncategorized: number
  byChannel: Record<string, number>
  byCreator: Record<string, number>
  byCategory: Record<string, number>
  byTag: Record<string, number>
  /** Entries with at least one active tag in the whole library. */
  tagged: number
  /** Total active (entry × tag) bindings in the whole library. */
  tagAssignments: number
  ready: number
  processing: number
  incomplete: number
}

export interface MigrationCategoryMember {
  categoryId: string
  oldCategoryId: string
  name: string
  creatorName?: string
  entryCount: number
}

export interface MigrationDuplicateGroup {
  baseName: string
  members: MigrationCategoryMember[]
  /** Set after the user explicitly merges the group. */
  mergedInto?: string
}

/** One-time audit of the v1 → v2 migration, surfaced in the UI until dismissed. */
export interface MigrationReport {
  fromVersion: number
  migratedAt: string
  backupPath?: string
  categoriesMigrated: number
  oldUncategorizedCount: number
  hashtagsExtracted: number
  tagsCreated: number
  duplicateGroups: MigrationDuplicateGroup[]
  dismissed?: boolean
}

export interface LibrarySnapshot {
  revision: number
  generatedAt: string
  entries: EntrySummary[]
  creators: Creator[]
  categories: Category[]
  tags: Tag[]
  tasks: TaskRecord[]
  conversations: ConversationLink[]
  counts: Counts
  settings: Settings
  health: HealthSnapshot
  capabilities: ChannelCapabilityView[]
  models: ModelCatalogView
  maintenance: MaintenanceState
  dataDir: string
  migration?: MigrationReport
}

// ---------------------------------------------------------------------------
// API payloads
// ---------------------------------------------------------------------------

export interface ImportPreviewRequest {
  text: string
}

export interface GetEntryRequest {
  id: string
}

export interface GetEntryResponse {
  detail: EntryDetail | null
  deletedConversation?: boolean
}

export interface UpdateEntryRequest {
  id: string
  patch: {
    note?: string
    starred?: boolean
    /** Complete set of section categories. An empty array means 未归类. */
    categoryIds?: string[]
    /**
     * @deprecated Single-category alias kept for older clients and agent tools.
     * `null` maps to an empty set. Prefer `categoryIds`.
     */
    categoryId?: string | null
  }
}

export interface CreateCategoryRequest {
  name: string
}

export interface RenameCategoryRequest {
  id: string
  name: string
}

export interface ReorderCategoriesRequest {
  orderedIds: string[]
}

export interface DeleteCategoryRequest {
  id: string
  /** Required when the category still contains entries; optional when empty. */
  moveTo?: { kind: 'category'; categoryId: string } | { kind: 'uncategorized' }
}

export interface MergeCategoriesRequest {
  sourceId: string
  targetId: string
}

export interface MergeCategoriesResponse {
  targetCategory: Category
  movedEntryIds: string[]
  removedCategoryId: string
}

export interface RemoveEntryTagRequest {
  entryId: string
  tagId: string
}

export interface RestoreEntryTagRequest {
  entryId: string
  tagId: string
}

export interface RegenerateEntryTagsRequest {
  id: string
}

export interface UpdateEntryTagsResponse {
  entry: EntrySummary
}

export interface DismissMigrationRequest {
  dismissed?: boolean
}

export interface ReorderCreatorsRequest {
  platform: PlatformId
  orderedIds: string[]
}

export interface AdoptSuggestionRequest {
  id: string
}

export interface AdoptSuggestionResponse {
  entry: EntrySummary
  /** First category created by this adoption (legacy single-category field). */
  createdCategory?: Category
  /** All categories newly created by adopting a multi-category suggestion. */
  createdCategories?: Category[]
  /** Categories the entry had before the suggestion was adopted. */
  previousCategoryIds: string[]
}

export interface DismissSuggestionRequest {
  id: string
}

export interface RegenerateSuggestionRequest {
  id: string
}

export interface RefreshEntryRequest {
  id: string
  parts?: ('info' | 'transcript' | 'comments' | 'suggest' | 'tags')[]
}

export interface RefreshEntryResponse {
  taskId: string
}

export interface DeleteEntryResponse {
  entryId: string
  removedConversationLinks: number
}

export interface RetryTaskStepRequest {
  taskId: string
  step: TaskStepKey
}

export interface CancelTaskRequest {
  taskId: string
}

export interface UpdateSettingsRequest {
  patch: {
    autoSuggest?: boolean
    autoTag?: boolean
    autoPresentation?: boolean
    suggestionModel?: SuggestionModelSetting
    transcription?: { providers: TranscriptionProviderConfig[] }
    collection?: { external?: ExternalCollectionConfig }
  }
}

export interface SetCredentialRequest {
  ref: string
  value: string
}

export interface ClearCredentialRequest {
  ref: string
}

export interface TestProviderRequest {
  providerId: string
}

export type LinkConversationRequest =
  | { sessionId: string; preparationId: string }
  | { sessionId: string; scope: ConversationScope; title: string }

export interface LinkConversationResponse {
  link: ConversationLink
}

export interface ConversationContextRequest {
  entryId?: string
  scope?: CollectionScope
}

export interface ConversationContextResponse {
  title: string
  /** Human-visible data card text (also sent to the model as the opening message). */
  card: string
  /** The minimal message that starts the conversation; undefined for ask-mode. */
  openingMessage?: string
  completeness: string
}

export interface BindConversationWorkspaceRequest {
  root: string
}

export interface BindConversationWorkspaceResponse {
  workspace: ConversationWorkspaceBinding | null
}

export interface ConversationDestinationRequest {
  scope: ConversationScope
}

export interface ConversationDestinationResponse {
  bound: boolean
  root?: string
  relativePath?: string
  absolutePath?: string
  title?: string
  workspaceTitle?: string
}

export interface PrepareConversationWorkspaceRequest {
  scope: ConversationScope
}

export type PrepareConversationWorkspaceResponse =
  | { bound: false }
  | {
      bound: true
      preparationId: string
      title: string
      scope: ConversationScope
      workDirectory: ConversationWorkDirectory
      cwd: string
      mode: 'workspace' | 'cwd'
      workspaceId?: string
      workspaceTitle: string
      notice?: string
    }

export interface GetConversationLinkRequest {
  sessionId: string
}

export interface GetConversationLinkResponse {
  link: ConversationLink | null
}

export interface RefreshHealthRequest {
  check?: 'all' | 'collection' | 'transcription'
}

// ---------------------------------------------------------------------------
// Client-side view state (not persisted by the Host)
// ---------------------------------------------------------------------------

export interface LibraryScope {
  kind: 'all' | 'uncategorized' | 'channel' | 'creator' | 'category' | 'tag'
  platform?: string
  creatorId?: string
  categoryId?: string
  tagIds?: string[]
  tagMatch?: 'any' | 'all'
  range?: CollectionScope
}

export interface UiFilters extends EntryFilters {
  starred?: boolean
  hasNote?: boolean
}
