/**
 * Conversation dock card ("来源资料卡"). Registered on `conversation.input.dock`
 * and rendered ONLY when the current DSH session is linked to a collection
 * entry or range via `api.listConversations()`.
 */
import React from 'react'
import type { ClientContext } from './contracts.js'
import type { CollectionApi } from './api.js'
import type { ConversationLink, EntryDetail } from '../types.js'
import { boardServices, selectBoardPanel } from './conversation.js'
import { navigateToBoard } from './nav.js'
import { IconArrowLeft } from './icons.js'
import { completenessText, entryTitle, errorMessage, latestCommentSnapshot, platformLabel } from './logic.js'
import { MCB_CSS } from './styles.js'

export interface ConversationDockCardProps {
  api: CollectionApi
  ctx: ClientContext
  sessionId?: string
}

export function ConversationDockCard(props: ConversationDockCardProps): React.ReactElement | null {
  const { api, ctx, sessionId } = props
  const [link, setLink] = React.useState<ConversationLink | null>(null)
  const [detail, setDetail] = React.useState<EntryDetail | null>(null)
  const [loadError, setLoadError] = React.useState('')
  const [nonce, setNonce] = React.useState(0)
  const cancelledRef = React.useRef(false)

  React.useEffect(() => {
    cancelledRef.current = false
    return () => {
      cancelledRef.current = true
    }
  }, [])

  React.useEffect(() => {
    if (!sessionId) {
      setLink(null)
      return
    }
    let cancelled = false
    setLoadError('')
    api
      .listConversations()
      .then((res) => {
        if (cancelled) return
        const found = (res.conversations ?? []).find((item) => item.sessionId === sessionId) ?? null
        setLink(found)
        if (!found || found.scope?.kind !== 'entry') {
          setDetail(null)
          return
        }
        return api
          .getEntry(found.scope.entryId)
          .then((result) => {
            if (cancelled) return
            setDetail(result.detail)
          })
          .catch(() => {
            if (!cancelled) setDetail(null)
          })
      })
      .catch((err) => {
        if (!cancelled) setLoadError(errorMessage(err))
      })
    return () => {
      cancelled = true
    }
  }, [api, sessionId, nonce])

  React.useEffect(() => {
    const onFocus = (): void => setNonce((n) => n + 1)
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [])

  if (!sessionId || !link) return null

  const services = boardServices(ctx)
  const canSelectPanel = Boolean(services.layout && typeof services.layout.selectPanel === 'function')
  const goBoard = (entryId?: string): void => {
    try {
      selectBoardPanel(services)
    } catch {
      // layout is optional; the intent still lands if the board is mounted
    }
    navigateToBoard(entryId ? { entryId } : {})
  }

  const entry = detail?.entry
  let title = link.title || '收藏分析'
  let sub = ''
  if (link.scope?.kind === 'entry') {
    if (entry) {
      title = entryTitle(entry)
      const snapshot = latestCommentSnapshot(detail as EntryDetail)
      sub = `正在讨论：${platformLabel(entry.platform)} · ${detail?.creator?.name ?? entry.authorName ?? '未知博主'} · ${detail?.category?.name ?? '未归类'} · ${completenessText(entry.status, snapshot?.items?.length)}`
    } else {
      sub = '对应的收藏条目已不在资料库中（原收藏可能已被删除），DSH 对话仍会保留。'
    }
  } else if (link.scope?.kind === 'collection') {
    const scope = link.scope.scope
    let scopeText = '当前分类'
    if (scope?.kind === 'all') scopeText = '全部收藏'
    else if (scope?.kind === 'uncategorized') scopeText = '未归类'
    else if (scope?.kind === 'channel') scopeText = platformLabel(scope.platform)
    else if (scope?.kind === 'creator' || scope?.kind === 'category') scopeText = '指定分类'
    else if (scope?.kind === 'tag') scopeText = '标签筛选'
    sub = `范围：${scopeText} · 资料由 DSH 通过收藏工具按需读取`
  }

  return (
    <div className="mcb-dock">
      <style>{MCB_CSS}</style>
      <div className="mcb-dockcard" role="region" aria-label="收藏来源资料卡">
        <div className="mcb-dockmain">
          <span className="mcb-docktitle" title={title}>
            {title}
          </span>
          <span className="mcb-docksub">{sub}</span>
          {loadError ? <span className="mcb-docksub">读取来源信息失败：{loadError}</span> : null}
        </div>
        <div className="mcb-dockactions">
          {link.scope?.kind === 'entry' && entry ? (
            <button
              type="button"
              className="mcb-btn mcb-btn-sm"
              onClick={() => goBoard(link.scope.kind === 'entry' ? link.scope.entryId : undefined)}
              title={canSelectPanel ? '返回收藏看板并打开这条收藏' : '返回看板需要当前界面提供布局服务'}
            >
              查看这条收藏
            </button>
          ) : null}
          <button
            type="button"
            className="mcb-btn mcb-btn-ghost mcb-btn-sm"
            onClick={() => goBoard()}
            title={canSelectPanel ? '返回收藏看板' : '返回看板需要当前界面提供布局服务'}
          >
            <IconArrowLeft size={13} /> 返回看板
          </button>
        </div>
      </div>
    </div>
  )
}
