/**
 * Header-only return entry for conversations that came from the collection
 * board. It lives in DSH's own session-header utilities; unlinked sessions
 * render nothing there and the composer area is never touched.
 */
import React from 'react'
import type { CollectionApi } from './api.js'
import type { ClientContext } from './contracts.js'
import type { ConversationLink } from '../types.js'
import { boardServices, selectBoardPanel } from './conversation.js'
import { navigateToBoard } from './nav.js'
import { IconCollectionReturn } from './icons.js'
import { errorMessage } from './logic.js'
import { MCB_CSS } from './styles.js'

export interface ConversationReturnButtonProps {
  api: CollectionApi
  ctx: ClientContext
  sessionId?: string
}

interface CachedLink {
  link: ConversationLink | null
}

export function ConversationReturnButton(props: ConversationReturnButtonProps): React.ReactElement | null {
  const { api, ctx, sessionId } = props
  const [link, setLink] = React.useState<ConversationLink | null>(null)
  const [retryNonce, setRetryNonce] = React.useState(0)
  const [error, setError] = React.useState('')
  const cacheRef = React.useRef<Map<string, CachedLink>>(new Map())
  // A link cached for session A must never be shown while session B's lookup
  // is pending or failing. State is updated synchronously in the effect below.
  const [renderedSessionId, setRenderedSessionId] = React.useState<string | undefined>(sessionId)

  React.useEffect(() => {
    setRenderedSessionId(sessionId)
    setError('')
    if (!sessionId) {
      setLink(null)
      return
    }
    const cached = cacheRef.current.get(sessionId)
    setLink(cached?.link ?? null)
    let cancelled = false
    api
      .getConversationLink(sessionId)
      .then((result) => {
        if (cancelled) return
        const next = result.link ?? null
        cacheRef.current.set(sessionId, { link: next })
        setLink(next)
        setError('')
      })
      .catch((err) => {
        if (cancelled) return
        // Keep only this exact session's previously successful cache. Never
        // fall back to a link from another session.
        const own = cacheRef.current.get(sessionId)
        setLink(own?.link ?? null)
        setError(errorMessage(err))
      })
    return () => {
      cancelled = true
    }
  }, [api, sessionId, retryNonce])

  React.useEffect(() => {
    if (!sessionId) return
    const retry = (): void => setRetryNonce((value) => value + 1)
    window.addEventListener('focus', retry)
    window.addEventListener('online', retry)
    return () => {
      window.removeEventListener('focus', retry)
      window.removeEventListener('online', retry)
    }
  }, [sessionId])

  if (!sessionId || renderedSessionId !== sessionId || link === null) return null

  const go = (): void => {
    try {
      selectBoardPanel(boardServices(ctx))
    } catch {
      // layout is optional; the navigation intent still lands if the board is mounted
    }
    navigateToBoard(
      link.scope.kind === 'entry'
        ? { entryId: link.scope.entryId }
        : { scope: link.scope.scope },
    )
  }

  const label = `返回收藏看板 · ${link.title || '收藏分析'}`
  return (
    <div className="mcb-return">
      <style>{MCB_CSS}</style>
      <button
        type="button"
        className="mcb-return-btn"
        onClick={go}
        title={label}
        aria-label={`返回收藏看板：${link.title || '收藏分析'}`}
      >
        <IconCollectionReturn size={15} />
      </button>
      {error ? <span className="mcb-sr-only">返回入口刷新失败，稍后会自动重试。</span> : null}
    </div>
  )
}
