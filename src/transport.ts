/**
 * Host ↔ Client transport: one exact Fetch route inside Connection's fence.
 *
 * Connection owns the Host/Origin check, browser-session authentication and
 * the Peer scope. This module registers one `POST /api/media-collection` route
 * and validates its envelope and payload with zod. No second server or RPC
 * channel exists.
 */

import { z } from 'zod'
import { ENDPOINT, ROUTE_PATH, type ErrorCategory, type NextAction } from './types.js'
import { errorCategoryToCode, type CollectionAction } from './actions.js'
import { ServiceError, type CollectionService } from './service.js'
import { failureOf, makeFailure } from './failure.js'

export interface FetchRoute {
  readonly path: string
  readonly methods: readonly ['POST']
  readonly requestBody: 'buffered'
  readonly fetch: (request: Request) => Promise<Response>
}

export interface HostConnection {
  readonly fetch: { register(route: FetchRoute): () => Promise<void> }
}

const envelopeSchema = z.object({
  type: z.literal('client-request'),
  rpcId: z.string(),
  method: z.string(),
  payload: z.unknown(),
})

const id = z.string().min(1).max(300)
const loose = z.object({}).passthrough()

const actionSchemas: Record<CollectionAction, z.ZodTypeAny> = {
  snapshot: z.object({ action: z.literal('snapshot') }).strict(),
  getEntry: z.object({ action: z.literal('getEntry'), id }).strict(),
  search: z
    .object({
      action: z.literal('search'),
      query: z.string().max(400),
      scope: loose,
      filters: loose.optional(),
    })
    .strict(),
  previewImport: z.object({ action: z.literal('previewImport'), text: z.string().max(20000) }).strict(),
  confirmImport: z
    .object({
      action: z.literal('confirmImport'),
      picks: z.array(z.object({ url: z.string(), kind: z.string(), videoId: z.string().optional(), title: z.string().optional(), authorName: z.string().optional() }).passthrough()).min(1).max(100),
      note: z.string().max(5000).optional(),
      requestId: z.string().max(200).optional(),
      saveOnly: z.boolean().optional(),
    })
    .strict(),
  updateEntry: z
    .object({
      action: z.literal('updateEntry'),
      id,
      patch: z
        .object({
          note: z.string().max(200000).optional(),
          starred: z.boolean().optional(),
          categoryIds: z.array(id).max(200).optional(),
          categoryId: z.string().nullable().optional(),
        })
        .strict(),
    })
    .strict(),
  createCategory: z.object({ action: z.literal('createCategory'), name: z.string().max(120) }).strict(),
  renameCategory: z.object({ action: z.literal('renameCategory'), id, name: z.string().max(120) }).strict(),
  reorderCategories: z.object({ action: z.literal('reorderCategories'), orderedIds: z.array(id).max(2000) }).strict(),
  deleteCategory: z
    .object({
      action: z.literal('deleteCategory'),
      id,
      moveTo: z.union([
        z.object({ kind: z.literal('category'), categoryId: id }).strict(),
        z.object({ kind: z.literal('uncategorized') }).strict(),
      ]).optional(),
    })
    .strict(),
  mergeCategories: z.object({ action: z.literal('mergeCategories'), sourceId: id, targetId: id }).strict(),
  reorderCreators: z.object({ action: z.literal('reorderCreators'), platform: z.string().max(80), orderedIds: z.array(id).max(2000) }).strict(),
  adoptSuggestion: z.object({ action: z.literal('adoptSuggestion'), id }).strict(),
  dismissSuggestion: z.object({ action: z.literal('dismissSuggestion'), id }).strict(),
  regenerateSuggestion: z.object({ action: z.literal('regenerateSuggestion'), id }).strict(),
  regeneratePresentation: z.object({ action: z.literal('regeneratePresentation'), id }).strict(),
  removeEntryTag: z.object({ action: z.literal('removeEntryTag'), entryId: id, tagId: id }).strict(),
  restoreEntryTag: z.object({ action: z.literal('restoreEntryTag'), entryId: id, tagId: id }).strict(),
  regenerateEntryTags: z.object({ action: z.literal('regenerateEntryTags'), id }).strict(),
  dismissMigration: z.object({ action: z.literal('dismissMigration'), dismissed: z.boolean().optional() }).strict(),
  refreshEntry: z
    .object({
      action: z.literal('refreshEntry'),
      id,
      parts: z.array(z.enum(['info', 'transcript', 'comments', 'suggest', 'tags'])).max(5).optional(),
    })
    .strict(),
  deleteEntry: z.object({ action: z.literal('deleteEntry'), id }).strict(),
  retryTaskStep: z.object({ action: z.literal('retryTaskStep'), taskId: id, step: z.enum(['fetch-info', 'media', 'transcribe', 'comments', 'suggest', 'tags']) }).strict(),
  cancelTask: z.object({ action: z.literal('cancelTask'), taskId: id }).strict(),
  updateSettings: z.object({ action: z.literal('updateSettings'), patch: loose }).strict(),
  setCredential: z.object({ action: z.literal('setCredential'), ref: z.string().max(200), value: z.string().min(1).max(20000) }).strict(),
  clearCredential: z.object({ action: z.literal('clearCredential'), ref: z.string().max(200) }).strict(),
  testProvider: z.object({ action: z.literal('testProvider'), providerId: id }).strict(),
  refreshHealth: z.object({ action: z.literal('refreshHealth'), check: z.enum(['all', 'collection', 'transcription']).optional() }).strict(),
  cleanupTemp: z.object({ action: z.literal('cleanupTemp') }).strict(),
  linkConversation: z
    .union([
      z.object({ action: z.literal('linkConversation'), sessionId: id, preparationId: id }).strict(),
      z.object({ action: z.literal('linkConversation'), sessionId: id, scope: loose, title: z.string().min(1).max(400) }).strict(),
    ]),
  conversationContext: z
    .object({ action: z.literal('conversationContext'), entryId: id.optional(), scope: loose.optional() })
    .strict(),
  listConversations: z.object({ action: z.literal('listConversations') }).strict(),
  getConversationLink: z.object({ action: z.literal('getConversationLink'), sessionId: id }).strict(),
  bindConversationWorkspace: z
    .object({ action: z.literal('bindConversationWorkspace'), root: z.string().min(1).max(4096) })
    .strict(),
  clearConversationWorkspace: z.object({ action: z.literal('clearConversationWorkspace') }).strict(),
  conversationDestination: z.object({ action: z.literal('conversationDestination'), scope: loose }).strict(),
  prepareConversationWorkspace: z.object({ action: z.literal('prepareConversationWorkspace'), scope: loose }).strict(),
}

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'cache-control': 'no-store' } })
}

function success(rpcId: string, value: unknown): Response {
  return json({ type: 'server-response', rpcId, result: { ok: true, value } })
}

function failure(
  rpcId: string,
  code: string,
  message: string,
  details: Record<string, unknown> = {},
  category?: ErrorCategory,
  nextAction?: NextAction,
): Response {
  return json({
    type: 'server-response',
    rpcId,
    result: { ok: false, error: { code, message, details: { ...details, ...(category ? { category } : {}), ...(nextAction ? { nextAction } : {}) } } },
  })
}

function correlation(body: unknown): string {
  return body !== null && typeof body === 'object' && 'rpcId' in body && typeof (body as { rpcId?: unknown }).rpcId === 'string'
    ? ((body as { rpcId: string }).rpcId)
    : 'invalid-request'
}

type AnyPayload = Record<string, unknown>

async function dispatch(service: CollectionService, action: CollectionAction, payload: AnyPayload): Promise<unknown> {
  switch (action) {
    case 'snapshot':
      return service.snapshot()
    case 'getEntry':
      return { detail: service.getEntryDetail(String(payload['id'])) }
    case 'search':
      return service.search({
        query: String(payload['query'] ?? ''),
        scope: payload['scope'] as never,
        ...(payload['filters'] !== undefined ? { filters: payload['filters'] as never } : {}),
      })
    case 'previewImport':
      return service.previewImport(String(payload['text'] ?? ''))
    case 'confirmImport':
      return service.confirmImport(payload as never)
    case 'updateEntry':
      return { entry: await service.updateEntry(payload as never) }
    case 'createCategory': {
      const category = await service.createCategory({ name: String(payload['name']) })
      return { category }
    }
    case 'renameCategory': {
      const category = await service.renameCategory({ id: String(payload['id']), name: String(payload['name']) })
      return { category }
    }
    case 'reorderCategories':
      return { categories: await service.reorderCategories({ orderedIds: payload['orderedIds'] as string[] }) }
    case 'deleteCategory':
      return service.deleteCategory(payload as never)
    case 'mergeCategories':
      return service.mergeCategories(payload as never)
    case 'reorderCreators':
      return { creators: await service.reorderCreators({ platform: String(payload['platform']), orderedIds: payload['orderedIds'] as string[] }) }
    case 'adoptSuggestion':
      return service.adoptSuggestion(payload as never)
    case 'dismissSuggestion':
      return service.dismissSuggestion({ id: String(payload['id']) })
    case 'regenerateSuggestion':
      return service.regenerateSuggestion({ id: String(payload['id']) })
    case 'regeneratePresentation':
      return service.regeneratePresentation({ id: String(payload['id']) })
    case 'removeEntryTag':
      return service.removeEntryTag({ entryId: String(payload['entryId']), tagId: String(payload['tagId']) })
    case 'restoreEntryTag':
      return service.restoreEntryTag({ entryId: String(payload['entryId']), tagId: String(payload['tagId']) })
    case 'regenerateEntryTags':
      return service.regenerateEntryTags({ id: String(payload['id']) })
    case 'dismissMigration':
      return service.dismissMigration({ ...(typeof payload['dismissed'] === 'boolean' ? { dismissed: payload['dismissed'] } : {}) })
    case 'refreshEntry':
      return service.refreshEntry(payload as never)
    case 'deleteEntry':
      return service.deleteEntry({ id: String(payload['id']) })
    case 'retryTaskStep':
      return service.retryTaskStep({ taskId: String(payload['taskId']), step: payload['step'] as never })
    case 'cancelTask':
      return service.cancelTask({ taskId: String(payload['taskId']) })
    case 'updateSettings':
      return service.updateSettings(payload as never)
    case 'setCredential':
      return service.setCredential(String(payload['ref']), String(payload['value']))
    case 'clearCredential':
      return service.clearCredential(String(payload['ref']))
    case 'testProvider':
      return service.testProvider(String(payload['providerId']))
    case 'refreshHealth':
      return { health: await service.refreshHealth({ check: payload['check'] as never }) }
    case 'cleanupTemp':
      return service.cleanupTemp()
    case 'linkConversation':
      return service.linkConversation(payload as never)
    case 'conversationContext':
      return service.conversationContext(payload as never)
    case 'listConversations':
      return service.listConversations()
    case 'getConversationLink':
      return service.getConversationLink({ sessionId: String(payload['sessionId']) })
    case 'bindConversationWorkspace':
      return service.bindConversationWorkspace({ root: String(payload['root']) })
    case 'clearConversationWorkspace':
      return service.clearConversationWorkspace()
    case 'conversationDestination':
      return service.conversationDestination(payload as never)
    case 'prepareConversationWorkspace':
      return service.prepareConversationWorkspace(payload as never)
    default:
      throw new ServiceError('invalid-request', '未知的收藏看板操作。')
  }
}

/** Build the exact route Connection registers; every failure stays inside the envelope. */
export function createCollectionRoute(service: CollectionService): FetchRoute {
  return {
    path: ROUTE_PATH,
    methods: ['POST'],
    requestBody: 'buffered',
    async fetch(request: Request): Promise<Response> {
      if (request.method !== 'POST' || new URL(request.url).pathname !== ROUTE_PATH) return new Response('not found', { status: 404 })
      const contentType = request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase()
      if (contentType !== 'application/json') return new Response('content type must be application/json', { status: 415 })
      let body: unknown
      try {
        body = await request.json()
      } catch {
        if (request.signal.aborted) return failure(correlation(body), 'media-collection/invalid-request', '请求已取消。')
        return new Response('body is not JSON', { status: 400 })
      }
      const envelope = envelopeSchema.safeParse(body)
      if (!envelope.success) {
        return failure(correlation(body), 'media-collection/invalid-request', '请求格式无效。')
      }
      const message = envelope.data
      if (message.method !== ENDPOINT) {
        return failure(message.rpcId, 'media-collection/invalid-request', 'RPC 方法与收藏看板端点不匹配。')
      }
      const rawPayload = message.payload
      if (rawPayload === null || typeof rawPayload !== 'object' || Array.isArray(rawPayload)) {
        return failure(message.rpcId, 'media-collection/invalid-request', '缺少操作名称。')
      }
      const action = (rawPayload as { action?: unknown }).action
      if (typeof action !== 'string' || !(action in actionSchemas)) {
        return failure(message.rpcId, 'media-collection/invalid-request', '未知的收藏看板操作。')
      }
      const schema = actionSchemas[action as CollectionAction]
      const parsed = schema.safeParse(rawPayload)
      if (!parsed.success) {
        const first = parsed.error.issues[0]
        return failure(message.rpcId, 'media-collection/invalid-request', first?.message ?? '请求参数无效。', {
          issues: parsed.error.issues.slice(0, 4).map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
        })
      }
      try {
        request.signal.throwIfAborted()
        const value = await dispatch(service, action as CollectionAction, parsed.data as AnyPayload)
        return success(message.rpcId, value)
      } catch (error) {
        if (error instanceof ServiceError) {
          const f = makeFailure({
            category: (error.category as ErrorCategory) ?? 'invalid-request',
            message: error.message,
            hint: error.hint,
            retryable: error.category === 'conflict' ? false : error.category === 'provider-unavailable' || error.category === 'network' || error.category === 'rate-limited',
            at: new Date().toISOString(),
          })
          return failure(message.rpcId, errorCategoryToCode(error.category), error.message.slice(0, 2000), { ...error.details, hint: error.hint, retryable: f.retryable }, f.category, f.nextAction)
        }
        if (request.signal.aborted) {
          return failure(message.rpcId, 'media-collection/network', '请求已取消。')
        }
        const failureInfo = failureOf(error)
        // Host fault: log the technical tail, return a safe generic message.
        console.warn('[media-collection-board] transport internal error:', failureInfo.technical ?? failureInfo.message)
        return failure(message.rpcId, 'media-collection/internal', '收藏看板遇到一个内部错误，请稍后重试。', {
          category: 'internal',
          retryable: true,
          nextAction: 'retry',
        })
      }
    },
  }
}
