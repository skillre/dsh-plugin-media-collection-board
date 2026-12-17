/**
 * Typed browser API over the Host's single Connection route.
 *
 * Wire format (same as the sibling sticky-wall):
 *   connection.rpc.call('/api', 'media-collection', { action, ...payload }, signal)
 * resolving `{ ok: true, value } | { ok: false, error: { code, message, details } }`.
 *
 * This layer owns only transport + unwrapping + light response normalization so
 * a malformed/partial response can never crash a slot tree. No Host object
 * crosses this boundary.
 */

import type { ClientConnectionLike, RpcResult } from './contracts.js'
import type {
  CollectionAction,
  CollectionActionMap,
  CollectionPayload,
  CollectionResult,
  ListConversationsResponse,
} from '../actions.js'
import { ENDPOINT } from '../types.js'
import type { EntryDetail, EntrySummary, HealthSnapshot, LibrarySnapshot, Settings } from '../types.js'

/** Failure raised by the Host (or by a malformed response); `code` is stable. */
export class ActionError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message)
    this.name = 'ActionError'
  }
}

export interface CollectionApi {
  snapshot(signal?: AbortSignal): Promise<LibrarySnapshot>
  getEntry(id: string, signal?: AbortSignal): Promise<{ detail: EntryDetail | null }>
  search(req: CollectionPayload<'search'>, signal?: AbortSignal): Promise<CollectionResult<'search'>>
  previewImport(text: string, signal?: AbortSignal): Promise<CollectionResult<'previewImport'>>
  confirmImport(req: CollectionPayload<'confirmImport'>, signal?: AbortSignal): Promise<CollectionResult<'confirmImport'>>
  updateEntry(req: CollectionPayload<'updateEntry'>, signal?: AbortSignal): Promise<CollectionResult<'updateEntry'>>
  createCategory(req: CollectionPayload<'createCategory'>, signal?: AbortSignal): Promise<CollectionResult<'createCategory'>>
  renameCategory(req: CollectionPayload<'renameCategory'>, signal?: AbortSignal): Promise<CollectionResult<'renameCategory'>>
  reorderCategories(req: CollectionPayload<'reorderCategories'>, signal?: AbortSignal): Promise<CollectionResult<'reorderCategories'>>
  deleteCategory(req: CollectionPayload<'deleteCategory'>, signal?: AbortSignal): Promise<CollectionResult<'deleteCategory'>>
  mergeCategories(req: CollectionPayload<'mergeCategories'>, signal?: AbortSignal): Promise<CollectionResult<'mergeCategories'>>
  reorderCreators(req: CollectionPayload<'reorderCreators'>, signal?: AbortSignal): Promise<CollectionResult<'reorderCreators'>>
  adoptSuggestion(id: string, signal?: AbortSignal): Promise<CollectionResult<'adoptSuggestion'>>
  dismissSuggestion(id: string, signal?: AbortSignal): Promise<CollectionResult<'dismissSuggestion'>>
  regenerateSuggestion(id: string, signal?: AbortSignal): Promise<CollectionResult<'regenerateSuggestion'>>
  regeneratePresentation(id: string, signal?: AbortSignal): Promise<CollectionResult<'regeneratePresentation'>>
  removeEntryTag(entryId: string, tagId: string, signal?: AbortSignal): Promise<CollectionResult<'removeEntryTag'>>
  restoreEntryTag(entryId: string, tagId: string, signal?: AbortSignal): Promise<CollectionResult<'restoreEntryTag'>>
  regenerateEntryTags(id: string, signal?: AbortSignal): Promise<CollectionResult<'regenerateEntryTags'>>
  dismissMigration(dismissed?: boolean, signal?: AbortSignal): Promise<CollectionResult<'dismissMigration'>>
  refreshEntry(req: CollectionPayload<'refreshEntry'>, signal?: AbortSignal): Promise<CollectionResult<'refreshEntry'>>
  deleteEntry(id: string, signal?: AbortSignal): Promise<CollectionResult<'deleteEntry'>>
  retryTaskStep(req: CollectionPayload<'retryTaskStep'>, signal?: AbortSignal): Promise<CollectionResult<'retryTaskStep'>>
  cancelTask(taskId: string, signal?: AbortSignal): Promise<CollectionResult<'cancelTask'>>
  updateSettings(req: CollectionPayload<'updateSettings'>, signal?: AbortSignal): Promise<CollectionResult<'updateSettings'>>
  setCredential(req: CollectionPayload<'setCredential'>, signal?: AbortSignal): Promise<CollectionResult<'setCredential'>>
  clearCredential(req: CollectionPayload<'clearCredential'>, signal?: AbortSignal): Promise<CollectionResult<'clearCredential'>>
  testProvider(providerId: string, signal?: AbortSignal): Promise<CollectionResult<'testProvider'>>
  refreshHealth(check?: 'all' | 'collection' | 'transcription', signal?: AbortSignal): Promise<CollectionResult<'refreshHealth'>>
  cleanupTemp(signal?: AbortSignal): Promise<CollectionResult<'cleanupTemp'>>
  linkConversation(req: CollectionPayload<'linkConversation'>, signal?: AbortSignal): Promise<CollectionResult<'linkConversation'>>
  conversationContext(
    req: CollectionPayload<'conversationContext'>,
    signal?: AbortSignal,
  ): Promise<CollectionResult<'conversationContext'>>
  listConversations(signal?: AbortSignal): Promise<ListConversationsResponse>
  getConversationLink(sessionId: string, signal?: AbortSignal): Promise<CollectionResult<'getConversationLink'>>
  bindConversationWorkspace(root: string, signal?: AbortSignal): Promise<CollectionResult<'bindConversationWorkspace'>>
  clearConversationWorkspace(signal?: AbortSignal): Promise<CollectionResult<'clearConversationWorkspace'>>
  conversationDestination(
    req: CollectionPayload<'conversationDestination'>,
    signal?: AbortSignal,
  ): Promise<CollectionResult<'conversationDestination'>>
  prepareConversationWorkspace(
    req: CollectionPayload<'prepareConversationWorkspace'>,
    signal?: AbortSignal,
  ): Promise<CollectionResult<'prepareConversationWorkspace'>>
}

function isRpcResult<T>(value: unknown): value is RpcResult<T> {
  return typeof value === 'object' && value !== null && typeof (value as { ok?: unknown }).ok === 'boolean'
}

function unwrap<T>(result: RpcResult<T>): T {
  if (!isRpcResult<T>(result)) {
    throw new ActionError('invalid-response', '收藏看板服务返回了无法识别的响应，请稍后重试。')
  }
  if (result.ok) return result.value
  const err = (result.error ?? {}) as { code?: unknown; message?: unknown; details?: unknown }
  const code = typeof err.code === 'string' && err.code !== '' ? err.code : 'media-collection/internal'
  const message = typeof err.message === 'string' && err.message !== '' ? err.message : '收藏看板操作失败，请稍后重试。'
  const details =
    typeof err.details === 'object' && err.details !== null && !Array.isArray(err.details)
      ? (err.details as Record<string, unknown>)
      : {}
  throw new ActionError(code, message, details)
}

function combineSignals(lifetime: AbortSignal, signal?: AbortSignal): AbortSignal {
  if (!signal) return lifetime
  try {
    const anyFn = (AbortSignal as unknown as { any?: (signals: AbortSignal[]) => AbortSignal }).any
    if (typeof anyFn === 'function') return anyFn.call(AbortSignal, [lifetime, signal])
  } catch {
    // fall through to a manual composite
  }
  const controller = new AbortController()
  const onAbort = (): void => controller.abort()
  if (lifetime.aborted || signal.aborted) controller.abort()
  else {
    lifetime.addEventListener('abort', onAbort, { once: true })
    signal.addEventListener('abort', onAbort, { once: true })
  }
  return controller.signal
}

function defaultHealth(): HealthSnapshot {
  return {
    checkedAt: '',
    items: [],
    ffmpeg: { status: 'unchecked' },
    tempDir: { status: 'ok', path: '' },
    builtinDouyin: { status: 'unchecked', message: '' },
    transcription: [],
    model: { status: 'none' },
    leftoverCount: 0,
  }
}

function defaultSettings(): Settings {
  return {
    autoSuggest: true,
    autoTag: true,
    autoPresentation: true,
    suggestionModel: { mode: 'follow-default' },
    transcription: { providers: [] },
    collection: {},
    tempMedia: { autoCleanup: true },
  }
}

function normalizeSnapshot(raw: LibrarySnapshot): LibrarySnapshot {
  const v = (raw ?? {}) as Partial<LibrarySnapshot>
  return {
    ...(v as LibrarySnapshot),
    revision: typeof v.revision === 'number' && Number.isFinite(v.revision) ? v.revision : 0,
    generatedAt: typeof v.generatedAt === 'string' ? v.generatedAt : '',
    entries: Array.isArray(v.entries)
      ? v.entries.map((entry) => {
          const legacy = entry as EntrySummary & { categoryId?: unknown }
          const categoryIds = Array.isArray(entry.categoryIds)
            ? entry.categoryIds
            : typeof legacy.categoryId === 'string'
              ? [legacy.categoryId]
              : []
          return { ...entry, categoryIds }
        })
      : [],
    creators: Array.isArray(v.creators) ? v.creators : [],
    categories: Array.isArray(v.categories) ? v.categories : [],
    tags: Array.isArray(v.tags) ? v.tags : [],
    tasks: Array.isArray(v.tasks) ? v.tasks : [],
    conversations: Array.isArray(v.conversations) ? v.conversations : [],
    counts: {
      all: v.counts?.all ?? 0,
      uncategorized: v.counts?.uncategorized ?? 0,
      byChannel: v.counts?.byChannel ?? {},
      byCreator: v.counts?.byCreator ?? {},
      byCategory: v.counts?.byCategory ?? {},
      byTag: v.counts?.byTag ?? {},
      tagged: v.counts?.tagged ?? 0,
      tagAssignments: v.counts?.tagAssignments ?? 0,
      ready: v.counts?.ready ?? 0,
      processing: v.counts?.processing ?? 0,
      incomplete: v.counts?.incomplete ?? 0,
    },
    settings: v.settings && typeof v.settings === 'object' ? { ...defaultSettings(), ...v.settings } : defaultSettings(),
    health: v.health && typeof v.health === 'object' ? { ...defaultHealth(), ...v.health } : defaultHealth(),
    capabilities: Array.isArray(v.capabilities) ? v.capabilities : [],
    models: {
      ...(v.models && typeof v.models === 'object' && v.models.defaultLabel ? { defaultLabel: v.models.defaultLabel } : {}),
      options: Array.isArray(v.models?.options) ? v.models.options : [],
      failures: Array.isArray(v.models?.failures) ? v.models.failures : [],
    },
    maintenance: {
      ...(v.maintenance && typeof v.maintenance === 'object' ? v.maintenance : {}),
      leftoverCount: typeof v.maintenance?.leftoverCount === 'number' ? v.maintenance.leftoverCount : 0,
    },
    dataDir: typeof v.dataDir === 'string' ? v.dataDir : '',
  }
}

/** Create the API bound to this plugin Fiber's lifetime AbortSignal. */
export function createApi(connection: ClientConnectionLike, lifetimeSignal: AbortSignal): CollectionApi {
  const call = async <A extends CollectionAction>(
    action: A,
    payload: CollectionPayload<A>,
    signal?: AbortSignal,
  ): Promise<CollectionResult<A>> => {
    const body: Record<string, unknown> =
      payload !== undefined && payload !== null && typeof payload === 'object'
        ? { ...(payload as Record<string, unknown>), action }
        : { action }
    const result = await connection.rpc.call<CollectionResult<A>>('/api', ENDPOINT, body, combineSignals(lifetimeSignal, signal))
    return unwrap<CollectionResult<A>>(result)
  }

  return {
    async snapshot(signal) {
      const value = await call('snapshot', undefined, signal)
      return normalizeSnapshot(value)
    },
    async getEntry(id, signal) {
      const value = await call('getEntry', { id }, signal)
      const detail =
        value && typeof value === 'object' && value.detail && typeof value.detail === 'object'
          ? {
              ...value.detail,
              categories: Array.isArray(value.detail.categories) ? value.detail.categories : [],
            }
          : null
      return { detail }
    },
    async search(req, signal) {
      const value = await call('search', req, signal)
      const items = Array.isArray(value?.items) ? value.items : []
      return {
        query: typeof value?.query === 'string' ? value.query : req.query,
        scope: value?.scope ?? req.scope,
        items,
        total: typeof value?.total === 'number' ? value.total : items.length,
      }
    },
    async previewImport(text, signal) {
      const value = await call('previewImport', { text }, signal)
      const candidates = Array.isArray(value?.candidates) ? value.candidates : []
      const unsupported = Array.isArray(value?.unsupported)
        ? value.unsupported.filter(
            (item): item is { url: string; reason: string } =>
              Boolean(item) && typeof item.url === 'string' && typeof item.reason === 'string',
          )
        : []
      return {
        candidates,
        needsChoice: typeof value?.needsChoice === 'boolean' ? value.needsChoice : candidates.length > 1,
        ...(typeof value?.message === 'string' ? { message: value.message } : {}),
        ...(unsupported.length > 0 ? { unsupported } : {}),
      }
    },
    async confirmImport(req, signal) {
      const value = await call('confirmImport', req, signal)
      const entries = Array.isArray(value?.entries) ? value.entries : []
      return {
        entries,
        createdIds: Array.isArray(value?.createdIds) ? value.createdIds : [],
        existingIds: Array.isArray(value?.existingIds) ? value.existingIds : [],
        taskIds: Array.isArray(value?.taskIds) ? value.taskIds : [],
      }
    },
    async updateEntry(req, signal) {
      return call('updateEntry', req, signal)
    },
    async createCategory(req, signal) {
      return call('createCategory', req, signal)
    },
    async renameCategory(req, signal) {
      return call('renameCategory', req, signal)
    },
    async reorderCategories(req, signal) {
      const value = await call('reorderCategories', req, signal)
      return { categories: Array.isArray(value?.categories) ? value.categories : [] }
    },
    async deleteCategory(req, signal) {
      return call('deleteCategory', req, signal)
    },
    async mergeCategories(req, signal) {
      return call('mergeCategories', req, signal)
    },
    async reorderCreators(req, signal) {
      const value = await call('reorderCreators', req, signal)
      return { creators: Array.isArray(value?.creators) ? value.creators : [] }
    },
    async adoptSuggestion(id, signal) {
      return call('adoptSuggestion', { id }, signal)
    },
    async dismissSuggestion(id, signal) {
      return call('dismissSuggestion', { id }, signal)
    },
    async regenerateSuggestion(id, signal) {
      return call('regenerateSuggestion', { id }, signal)
    },
    async regeneratePresentation(id, signal) {
      return call('regeneratePresentation', { id }, signal)
    },
    async removeEntryTag(entryId, tagId, signal) {
      return call('removeEntryTag', { entryId, tagId }, signal)
    },
    async restoreEntryTag(entryId, tagId, signal) {
      return call('restoreEntryTag', { entryId, tagId }, signal)
    },
    async regenerateEntryTags(id, signal) {
      return call('regenerateEntryTags', { id }, signal)
    },
    async dismissMigration(dismissed = true, signal) {
      return call('dismissMigration', { dismissed }, signal)
    },
    async refreshEntry(req, signal) {
      return call('refreshEntry', req, signal)
    },
    async deleteEntry(id, signal) {
      return call('deleteEntry', { id }, signal)
    },
    async retryTaskStep(req, signal) {
      return call('retryTaskStep', req, signal)
    },
    async cancelTask(taskId, signal) {
      return call('cancelTask', { taskId }, signal)
    },
    async updateSettings(req, signal) {
      return call('updateSettings', req, signal)
    },
    async setCredential(req, signal) {
      const value = await call('setCredential', req, signal)
      return {
        credentialRefs: Array.isArray(value?.credentialRefs) ? value.credentialRefs : [],
        health: value?.health ?? defaultHealth(),
      }
    },
    async clearCredential(req, signal) {
      const value = await call('clearCredential', req, signal)
      return {
        credentialRefs: Array.isArray(value?.credentialRefs) ? value.credentialRefs : [],
        health: value?.health ?? defaultHealth(),
      }
    },
    async testProvider(providerId, signal) {
      return call('testProvider', { providerId }, signal)
    },
    async refreshHealth(check, signal) {
      const value = await call('refreshHealth', check === undefined ? {} : { check }, signal)
      return { health: value?.health ?? defaultHealth() }
    },
    async cleanupTemp(signal) {
      const value = await call('cleanupTemp', undefined, signal)
      return {
        health: value?.health ?? defaultHealth(),
        maintenance: value?.maintenance ?? { leftoverCount: 0 },
      }
    },
    async linkConversation(req, signal) {
      return call('linkConversation', req, signal)
    },
    async conversationContext(req, signal) {
      return call('conversationContext', req, signal)
    },
    async listConversations(signal) {
      const value = await call('listConversations', undefined, signal)
      return { conversations: Array.isArray(value?.conversations) ? value.conversations : [] }
    },
    async getConversationLink(sessionId, signal) {
      return call('getConversationLink', { sessionId }, signal)
    },
    async bindConversationWorkspace(root, signal) {
      return call('bindConversationWorkspace', { root }, signal)
    },
    async clearConversationWorkspace(signal) {
      return call('clearConversationWorkspace', undefined, signal)
    },
    async conversationDestination(req, signal) {
      return call('conversationDestination', req, signal)
    },
    async prepareConversationWorkspace(req, signal) {
      return call('prepareConversationWorkspace', req, signal)
    },
  }
}

// Re-export the action map type alias for consumers that build typed requests.
export type { CollectionActionMap }
