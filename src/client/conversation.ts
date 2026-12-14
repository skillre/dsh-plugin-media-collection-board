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
}

/**
 * context → create native session → (prompt) → link → open.
 * Throws a plain Error with a readable Chinese message on any failed step.
 */
export async function openNativeConversation(args: OpenConversationArgs): Promise<OpenConversationResult> {
  const context = await args.api.conversationContext(args.context)
  const title = typeof context?.title === 'string' && context.title !== '' ? context.title : '收藏分析'
  const sessionId = await args.sessions.create({})
  if (typeof sessionId !== 'string' || sessionId === '') throw new Error('未能创建 DSH 对话，请稍后重试。')
  const opening = args.mode === 'ask' ? undefined : context.openingMessage
  await args.sessions.using(sessionId, { source: 'gateway' }, async (reference) => {
    await reference.ready
    if (typeof opening === 'string' && opening.trim() !== '') {
      const result = await reference.binding.session.prompt([{ type: 'text', text: opening }], 'queue')
      if (!result || result.ok !== true) {
        const message = result && result.ok === false && result.error && result.error.message ? result.error.message : ''
        throw new Error(message || '开场消息没有发送成功，可在 DSH 对话中继续输入。')
      }
    }
  })
  try {
    await args.api.linkConversation({ sessionId, scope: args.scope, title })
  } catch (error) {
    const message = error && typeof error === 'object' && 'message' in error ? String((error as { message: unknown }).message) : String(error)
    throw new Error(`对话已创建，但记录来源关联失败：${message}`)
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
  return { sessionId, title, opened }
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
