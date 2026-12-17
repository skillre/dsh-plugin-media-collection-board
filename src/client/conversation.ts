/**
 * Native DSH conversation helpers.
 *
 * "让 DSH 分析" / "问这份收藏" must open a *real* DSH session — never a fake
 * in-plugin chat. The optional `sessions` / `uiWorkspace` services are read
 * defensively (they may be absent or not injected yet); callers fall back to a
 * copyable context card when they are missing.
 */

import type { CollectionApi } from './api.js'
import type { ClientContext, LayoutLike, SessionsLike, UiWorkspaceLike } from './contracts.js'
import type { ConversationContextRequest, ConversationScope } from '../types.js'

export interface BoardServices {
  sessions?: SessionsLike
  uiWorkspace?: UiWorkspaceLike
  layout?: LayoutLike
}

/** Read a Cordis service defensively: direct property first, then `ctx.get(name)`. */
export function readService<T>(ctx: unknown, key: string): T | undefined {
  if (!ctx) return undefined
  try {
    const direct = (ctx as Record<string, unknown>)[key]
    if (direct !== undefined && direct !== null) return direct as T
  } catch {
    // optional service access may throw when it is not provided
  }
  try {
    const getter = (ctx as { get?: unknown }).get
    if (typeof getter === 'function') {
      const value = (getter as (name: string) => unknown).call(ctx, key)
      if (value !== undefined && value !== null) return value as T
    }
  } catch {
    // ignore
  }
  return undefined
}

export function boardServices(ctx: unknown): BoardServices {
  return {
    sessions: readService<SessionsLike>(ctx, 'sessions'),
    uiWorkspace: readService<UiWorkspaceLike>(ctx, 'uiWorkspace'),
    layout: readService<LayoutLike>(ctx, 'layout'),
  }
}

export interface OpenConversationArgs {
  api: CollectionApi
  sessions: SessionsLike
  uiWorkspace?: UiWorkspaceLike
  /** `{entryId}` for a single entry, `{scope}` for the current tree node. */
  context: ConversationContextRequest
  /** Link scope stored by the Host: `{kind:'entry', entryId}` or `{kind:'collection', scope}`. */
  scope: ConversationScope
  /**
   * analyze: send the Host opening message (single entry analysis)
   * ask: link + open without sending anything
   * range: send the Host opening message when present (collection scope)
   */
  mode: 'analyze' | 'ask' | 'range'
}

export interface OpenConversationResult {
  sessionId: string
  title: string
  /** True when `uiWorkspace.openSession` was available and accepted the call. */
  opened: boolean
  /** Non-blocking warning, e.g. the session was created but not attached to a workspace. */
  notice?: string
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Host creates the session first and attaches it to its workspace second. A
 * failed attach throws `session/workspace-attach-failed` while the session
 * already exists; keep it instead of treating the whole create as failed.
 */
export function sessionIdFromWorkspaceAttachFailure(error: unknown): string | undefined {
  if (error === null || typeof error !== 'object') return undefined
  const rpcError = (error as { rpcError?: unknown }).rpcError
  const candidates = [rpcError, error]
  for (const candidate of candidates) {
    if (candidate === null || typeof candidate !== 'object') continue
    const record = candidate as { code?: unknown; details?: unknown }
    if (record.code !== 'session/workspace-attach-failed') continue
    const details = record.details
    if (details !== null && typeof details === 'object') {
      const sessionId = (details as { sessionId?: unknown }).sessionId
      if (typeof sessionId === 'string' && sessionId !== '') return sessionId
    }
  }
  return undefined
}

/**
 * context → prepare directory/preparation → create native session → link →
 * (prompt) → open.
 * Throws a plain Error with a readable Chinese message on any failed step.
 */
export async function openNativeConversation(args: OpenConversationArgs): Promise<OpenConversationResult> {
  const context = await args.api.conversationContext(args.context)
  let title = typeof context?.title === 'string' && context.title !== '' ? context.title : '收藏分析'
  let notice = ''

  const prepared = await args.api.prepareConversationWorkspace({ scope: args.scope })
  let sessionId = ''
  if (prepared.bound) {
    try {
      sessionId =
        prepared.workspaceId !== undefined
          ? await args.sessions.create({ workspaceId: prepared.workspaceId })
          : await args.sessions.create({ cwd: prepared.cwd })
    } catch (error) {
      const partialSessionId = sessionIdFromWorkspaceAttachFailure(error)
      if (partialSessionId === undefined) throw error
      sessionId = partialSessionId
      notice = '对话已创建并设置好工作目录，但未加入 DSH 工作区分组。'
    }
    if (typeof sessionId !== 'string' || sessionId === '') throw new Error('未能创建 DSH 对话，请稍后重试。')
    if (typeof prepared.title === 'string' && prepared.title !== '') title = prepared.title
    try {
      await args.api.linkConversation({ sessionId, preparationId: prepared.preparationId })
    } catch (error) {
      throw new Error(`对话已创建，但记录来源关联失败：${errorText(error)}`)
    }
    if (typeof prepared.notice === 'string' && prepared.notice !== '') {
      notice = notice === '' ? prepared.notice : `${notice} ${prepared.notice}`
    }
  } else {
    // Unbound keeps today's default DSH location and the legacy association
    // shape; no directory is created as a side effect of analysis.
    try {
      sessionId = await args.sessions.create({})
    } catch (error) {
      throw new Error(`未能创建 DSH 对话：${errorText(error)}`)
    }
    if (typeof sessionId !== 'string' || sessionId === '') throw new Error('未能创建 DSH 对话，请稍后重试。')
    try {
      await args.api.linkConversation({ sessionId, scope: args.scope, title })
    } catch (error) {
      throw new Error(`对话已创建，但记录来源关联失败：${errorText(error)}`)
    }
  }

  const opening = args.mode === 'ask' ? undefined : context.openingMessage
  if (typeof opening === 'string' && opening.trim() !== '') {
    try {
      await args.sessions.using(sessionId, { source: 'gateway' }, async (reference) => {
        await reference.ready
        const result = await reference.binding.session.prompt([{ type: 'text', text: opening }], 'queue')
        if (!result || result.ok !== true) {
          const message = result && result.ok === false && result.error && result.error.message ? result.error.message : ''
          throw new Error(message || '开场消息没有发送成功，可在 DSH 对话中继续输入。')
        }
      })
    } catch (error) {
      if (notice === '') {
        throw new Error(`对话已创建并关联，但开场消息没有发送成功：${errorText(error)}`)
      }
      notice = `${notice} 开场消息没有发送成功：${errorText(error)}`
    }
  }
  let opened = false
  if (args.uiWorkspace && typeof args.uiWorkspace.openSession === 'function') {
    try {
      args.uiWorkspace.openSession(sessionId)
      opened = true
    } catch {
      opened = false
    }
  }
  return { sessionId, title, opened, ...(notice !== '' ? { notice } : {}) }
}

/** Switch the main panel back to the board (best effort — layout may be absent). */
export function selectBoardPanel(services: BoardServices): boolean {
  if (!services.layout || typeof services.layout.selectPanel !== 'function') return false
  try {
    services.layout.selectPanel('media-collection-board')
    return true
  } catch {
    return false
  }
}
