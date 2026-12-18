/**
 * Reading panel: header (title / meta / actions), the three reading tabs
 * (transcript, top comments, my notes with autosave), related native DSH
 * conversations, and the category / delete dialogs.
 */
import React from 'react'
import type { ClientContext } from './contracts.js'
import type { CollectionApi } from './api.js'
import type { CommentsState, ConversationLink, EntryDetail, Failure, SearchField, Category, CategorySuggestion, Tag } from '../types.js'
import { boardServices, openNativeConversation } from './conversation.js'
import {
  IconArrowLeft,
  IconChat,
  IconClose,
  IconCollapse,
  IconCopy,
  IconExpand,
  IconExternal,
  IconMore,
  IconRefresh,
  IconStar,
} from './icons.js'
import {
  buildEntryMarkdown,
  completenessText,
  copyText,
  errorCode,
  errorMessage,
  entryTitle,
  formatDate,
  formatDateTime,
  formatDateTimeShort,
  formatDuration,
  formatSeconds,
  highlightRanges,
  isAbortError,
  latestCommentSnapshot,
  nextActionToSettings,
  platformLabel,
  tabForMatch,
  transcriptSourceLabel,
  type MatchFocus,
  type SettingsGroupId,
} from './logic.js'
import { activePresentation, needsPresentation, textLength } from '../presentation.js'
import { ConfirmDialog, HighlightedText, MenuTrigger, SuggestionRow, CategoryChooserDialog, type MenuItemDef } from './ui.js'

type TabId = 'transcript' | 'comments' | 'notes'
type RefreshPart = 'info' | 'transcript' | 'tags' | 'comments' | 'suggest'

export interface DetailPanelProps {
  api: CollectionApi
  ctx: ClientContext
  entryId: string
  summaryTitle?: string
  focusHint?: MatchFocus | null
  expanded: boolean
  onToggleExpanded: () => void
  onClose: () => void
  onDeleted: (entryId: string) => void
  onOpenSettings: (group: SettingsGroupId) => void
  onChanged: () => void | Promise<void>
  refreshToken: number
  notify: (kind: 'ok' | 'error' | 'info', text: string) => void
  categories: Category[]
  tags: Tag[]
  modelAvailable?: boolean
}

function sortConversations(list: readonly ConversationLink[]): ConversationLink[] {
  return list
    .slice()
    .sort((a, b) => {
      const at = Date.parse(a.lastOpenedAt || a.createdAt || '')
      const bt = Date.parse(b.lastOpenedAt || b.createdAt || '')
      return (Number.isFinite(bt) ? bt : 0) - (Number.isFinite(at) ? at : 0)
    })
}

function tagOriginPrefix(kinds: string[]): string {
  const caption = kinds.includes('caption')
  const ai = kinds.includes('ai')
  if (caption && ai) return '#✦'
  if (caption) return '#'
  if (ai) return '✦'
  return ''
}

export function DetailPanel(props: DetailPanelProps): React.ReactElement {
  const { api, ctx, entryId, focusHint, expanded, onClose, onDeleted, onOpenSettings, onChanged, refreshToken, categories, tags } = props

  const [detail, setDetail] = React.useState<EntryDetail | null>(null)
  const [phase, setPhase] = React.useState<'loading' | 'ready' | 'missing' | 'error'>('loading')
  const [loadError, setLoadError] = React.useState('')
  const [reloadNonce, setReloadNonce] = React.useState(0)
  const [tab, setTab] = React.useState<TabId>(tabForMatch(focusHint))
  const [find, setFind] = React.useState(focusHint?.field === 'transcript' ? focusHint.query : '')
  const [expandedComments, setExpandedComments] = React.useState<Record<number, boolean>>({})
  const [showHeatNote, setShowHeatNote] = React.useState(false)
  const [rawOpen, setRawOpen] = React.useState(false)
  const [presentationBusy, setPresentationBusy] = React.useState(false)
  const [presentationError, setPresentationError] = React.useState('')
  const [tagActionBusy, setTagActionBusy] = React.useState(false)
  const [tagBusyId, setTagBusyId] = React.useState<string | null>(null)
  const [removedTagsOpen, setRemovedTagsOpen] = React.useState(false)

  // ---- notes autosave ----
  const [draft, setDraft] = React.useState('')
  const [saveState, setSaveState] = React.useState<'idle' | 'pending' | 'saving' | 'error'>('idle')
  const [saveError, setSaveError] = React.useState('')
  const [savedAt, setSavedAt] = React.useState<string | null>(null)
  const draftRef = React.useRef('')
  const persistedRef = React.useRef('')
  const dirtyRef = React.useRef(false)
  const saveSeqRef = React.useRef(0)
  const activeEntryRef = React.useRef(entryId)
  const loadedRef = React.useRef<string | null>(null)
  const detailRef = React.useRef<EntryDetail | null>(null)

  // ---- action states ----
  const [actionError, setActionError] = React.useState('')
  const [suggestBusy, setSuggestBusy] = React.useState(false)
  const [starBusy, setStarBusy] = React.useState(false)
  const [categoryOpen, setCategoryOpen] = React.useState(false)
  const [deleteOpen, setDeleteOpen] = React.useState(false)
  const [deleteBusy, setDeleteBusy] = React.useState(false)
  const [deleteError, setDeleteError] = React.useState('')
  const [refreshState, setRefreshState] = React.useState<'idle' | 'busy' | 'ok' | 'error'>('idle')
  const [refreshMsg, setRefreshMsg] = React.useState('')
  const [markdownState, setMarkdownState] = React.useState<'idle' | 'ok' | 'error'>('idle')
  const [transcriptCopy, setTranscriptCopy] = React.useState<'idle' | 'ok' | 'error'>('idle')
  const [analysisBusy, setAnalysisBusy] = React.useState(false)
  const [analysisError, setAnalysisError] = React.useState('')
  const [fallback, setFallback] = React.useState<{ title: string; card: string; completeness: string } | null>(null)
  const [fallbackCopy, setFallbackCopy] = React.useState<'idle' | 'ok' | 'error'>('idle')
  const [sessionNotice, setSessionNotice] = React.useState('')

  const bodyRef = React.useRef<HTMLDivElement>(null)
  const relatedRef = React.useRef<HTMLDivElement>(null)
  const onCloseRef = React.useRef(onClose)
  onCloseRef.current = onClose

  const reload = React.useCallback((): void => setReloadNonce((n) => n + 1), [])

  // ---- load detail (on entry change, snapshot revision, manual reload) ----
  React.useEffect(() => {
    const id = entryId
    let cancelled = false
    const controller = new AbortController()
    const isNew = loadedRef.current !== id
    activeEntryRef.current = id
    if (isNew) {
      loadedRef.current = id
      detailRef.current = null
      setDetail(null)
      setPhase('loading')
      setLoadError('')
      setTab(tabForMatch(focusHint))
      setFind(focusHint && focusHint.field === 'transcript' ? focusHint.query : '')
      setExpandedComments({})
      setShowHeatNote(false)
      setRawOpen(false)
      setPresentationBusy(false)
      setPresentationError('')
      setActionError('')
      setSuggestBusy(false)
      setStarBusy(false)
      setCategoryOpen(false)
      setDeleteOpen(false)
      setDeleteError('')
      setDeleteBusy(false)
      setRefreshState('idle')
      setRefreshMsg('')
      setMarkdownState('idle')
      setTranscriptCopy('idle')
      setAnalysisBusy(false)
      setAnalysisError('')
      setFallback(null)
      setSessionNotice('')
      setFallbackCopy('idle')
      draftRef.current = ''
      persistedRef.current = ''
      dirtyRef.current = false
      saveSeqRef.current += 1
      setDraft('')
      setSaveState('idle')
      setSaveError('')
      setSavedAt(null)
    }
    api
      .getEntry(id, controller.signal)
      .then((res) => {
        if (cancelled || activeEntryRef.current !== id) return
        const next = res.detail
        if (!next || !next.entry) {
          detailRef.current = null
          setDetail(null)
          setPhase('missing')
          return
        }
        detailRef.current = next
        setDetail(next)
        setPhase('ready')
        setLoadError('')
        const serverNote = typeof next.entry.note === 'string' ? next.entry.note : ''
        if (!dirtyRef.current) {
          persistedRef.current = serverNote
          draftRef.current = serverNote
          setDraft(serverNote)
          setSaveState((s) => (s === 'error' ? 'idle' : s))
        } else if (persistedRef.current === '') {
          persistedRef.current = serverNote
        }
      })
      .catch((err) => {
        if (cancelled || isAbortError(err) || activeEntryRef.current !== id) return
        if (errorCode(err).endsWith('not-found')) {
          detailRef.current = null
          setDetail(null)
          setPhase('missing')
          return
        }
        const message = errorMessage(err)
        setLoadError(message)
        if (detailRef.current) {
          // keep showing stale detail, surface the error softly
          setPhase('ready')
        } else {
          setPhase('error')
        }
      })
    return () => {
      cancelled = true
      controller.abort()
    }
    // focusHint is intentionally read only when switching entries
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entryId, refreshToken, reloadNonce])

  // ---- best-effort flush of a pending note when leaving the entry / closing ----
  React.useEffect(() => {
    const id = entryId
    return () => {
      const value = draftRef.current
      if (dirtyRef.current && value !== persistedRef.current) {
        dirtyRef.current = false
        persistedRef.current = value
        try {
          void api.updateEntry({ id, patch: { note: value } }).catch(() => {})
        } catch {
          // best effort
        }
      }
    }
  }, [api, entryId])

  // ---- Escape closes the panel (modals / menus stop propagation first) ----
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      onCloseRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // ---- scroll to the search hit once loaded ----
  React.useEffect(() => {
    if (phase !== 'ready' || !focusHint) return
    const timer = setTimeout(() => {
      try {
        const root = bodyRef.current
        if (!root) return
        let el: Element | null = null
        if (tab === 'transcript' && typeof focusHint.paragraphIndex === 'number') {
          el = root.querySelector('[data-para-index="' + String(focusHint.paragraphIndex) + '"]')
        } else if (tab === 'comments' && typeof focusHint.commentRank === 'number') {
          el = root.querySelector('[data-comment-rank="' + String(focusHint.commentRank) + '"]')
        }
        const target = el as HTMLElement | null
        if (target && typeof target.scrollIntoView === 'function') target.scrollIntoView({ block: 'center' })
      } catch {
        // jsdom / older browsers
      }
    }, 80)
    return () => clearTimeout(timer)
  }, [phase, entryId, focusHint, tab])

  // ---- re-apply the search focus hint when the same entry is reopened with another hit ----
  React.useEffect(() => {
    setTab(tabForMatch(focusHint))
    setFind(focusHint && focusHint.field === 'transcript' ? focusHint.query : '')
  }, [entryId, focusHint])

  // ---- note saving ----
  const doSaveRef = React.useRef<(id: string, value: string) => Promise<void>>(async () => {})
  doSaveRef.current = async (id: string, value: string): Promise<void> => {
    const seq = ++saveSeqRef.current
    if (activeEntryRef.current === id) {
      setSaveState('saving')
      setSaveError('')
    }
    try {
      await api.updateEntry({ id, patch: { note: value } })
      if (seq !== saveSeqRef.current) return
      if (activeEntryRef.current === id) {
        persistedRef.current = value
        setSavedAt(new Date().toISOString())
        const stillDirty = draftRef.current !== value
        dirtyRef.current = stillDirty
        setSaveState(stillDirty ? 'pending' : 'idle')
      }
    } catch (err) {
      if (seq !== saveSeqRef.current) return
      if (activeEntryRef.current === id) {
        dirtyRef.current = draftRef.current !== persistedRef.current
        setSaveState('error')
        setSaveError(errorMessage(err))
      }
    }
  }

  React.useEffect(() => {
    if (phase !== 'ready') return
    if (draft === persistedRef.current) {
      dirtyRef.current = false
      return
    }
    dirtyRef.current = true
    const id = entryId
    const timer = setTimeout(() => {
      void doSaveRef.current(id, draft)
    }, 700)
    return () => clearTimeout(timer)
  }, [draft, entryId, phase])

  const changeNote = (value: string): void => {
    draftRef.current = value
    setDraft(value)
    setSaveError('')
    const dirty = value !== persistedRef.current
    dirtyRef.current = dirty
    if (!dirty) setSaveState('idle')
    else setSaveState((s) => (s === 'saving' ? s : 'pending'))
  }

  // ---- actions ----
  const entry = detail?.entry
  const services = boardServices(ctx)
  const conversations = React.useMemo(() => sortConversations(detail?.conversations ?? []), [detail?.conversations])

  const toggleStar = async (): Promise<void> => {
    if (!entry || starBusy) return
    setStarBusy(true)
    setActionError('')
    try {
      await api.updateEntry({ id: entry.id, patch: { starred: !entry.starred } })
      await onChanged()
      reload()
    } catch (err) {
      setActionError(errorMessage(err))
    } finally {
      setStarBusy(false)
    }
  }

  const adopt = async (): Promise<void> => {
    const suggestion = entry?.suggestion
    if (!entry || !suggestion || suggestBusy) return
    setSuggestBusy(true)
    setActionError('')
    try {
      await api.adoptSuggestion(suggestion.id)
      await onChanged()
      reload()
      props.notify('ok', '已采用分类建议')
    } catch (err) {
      setActionError(errorMessage(err))
    } finally {
      setSuggestBusy(false)
    }
  }

  const regenerate = async (): Promise<void> => {
    if (!entry || suggestBusy) return
    const id = entry.suggestion?.id ?? entry.id
    setSuggestBusy(true)
    setActionError('')
    try {
      await api.regenerateSuggestion(id)
      await onChanged()
      reload()
      props.notify('ok', '已开始重新自动归类')
    } catch (err) {
      setActionError(errorMessage(err))
    } finally {
      setSuggestBusy(false)
    }
  }

  const regeneratePresentation = async (): Promise<void> => {
    if (!entry || presentationBusy) return
    setPresentationBusy(true)
    setPresentationError('')
    setActionError('')
    try {
      const res = await api.regeneratePresentation(entry.id)
      await onChanged()
      reload()
      const failed = res.entry.presentation?.status === 'failed'
      if (failed) {
        setPresentationError(res.entry.presentation?.error?.message ?? '暂时没能提炼标题与摘要，已先显示短标题。')
      } else {
        props.notify('ok', '已开始重新提炼标题与摘要')
      }
    } catch (err) {
      setPresentationError(errorMessage(err))
    } finally {
      setPresentationBusy(false)
    }
  }

  const dismiss = async (): Promise<void> => {
    const suggestion = entry?.suggestion
    if (!entry || !suggestion || suggestBusy) return
    setSuggestBusy(true)
    setActionError('')
    try {
      await api.dismissSuggestion(suggestion.id)
      await onChanged()
      reload()
    } catch (err) {
      setActionError(errorMessage(err))
    } finally {
      setSuggestBusy(false)
    }
  }

  const refresh = async (parts?: RefreshPart[]): Promise<void> => {
    if (!entry) return
    setRefreshState('busy')
    setRefreshMsg('')
    setActionError('')
    try {
      await api.refreshEntry(parts ? { id: entry.id, parts } : { id: entry.id })
      setRefreshState('ok')
      setRefreshMsg('已加入刷新任务，可在任务面板查看进度。')
      if (parts && parts.length === 1 && parts[0] === 'comments') props.notify('info', '已开始刷新热门评论')
      await onChanged()
      reload()
    } catch (err) {
      setRefreshState('error')
      setRefreshMsg(errorMessage(err))
    }
  }

  const confirmDelete = async (): Promise<void> => {
    if (!entry || deleteBusy) return
    setDeleteBusy(true)
    setDeleteError('')
    try {
      await api.deleteEntry(entry.id)
      setDeleteBusy(false)
      setDeleteOpen(false)
      onDeleted(entry.id)
    } catch (err) {
      setDeleteError(errorMessage(err))
      setDeleteBusy(false)
    }
  }

  const copyTranscript = async (text: string): Promise<void> => {
    const ok = await copyText(text)
    setTranscriptCopy(ok ? 'ok' : 'error')
    if (!ok) props.notify('error', '复制失败，请检查剪贴板权限。')
  }

  const copyMarkdown = async (): Promise<void> => {
    if (!detail) return
    const extraTags = (entry?.tags ?? []).flatMap((binding) => {
      const tag = tags.find((item) => item.id === binding.tagId)
      return tag === undefined ? [] : [{ name: tag.name, origins: binding.origins.map((origin) => origin.kind) }]
    })
    const md = buildEntryMarkdown(detail, {
      note: draftRef.current,
      creatorName: detail.creator?.name,
      categoryName: detail.categories.length > 0 ? detail.categories.map((category) => category.name).join('、') : '未归类',
      sourceLabel: entry?.transcript ? transcriptSourceLabel(entry.transcript) : undefined,
      tags: extraTags,
    })
    const ok = await copyText(md)
    setMarkdownState(ok ? 'ok' : 'error')
    if (ok) props.notify('ok', '已复制为 Markdown（文字稿、评论、笔记）')
    else props.notify('error', '复制失败，请检查剪贴板权限。')
  }

  const startConversation = async (mode: 'analyze' | 'ask'): Promise<void> => {
    if (!entry || analysisBusy) return
    setAnalysisBusy(true)
    setAnalysisError('')
    setFallback(null)
    setSessionNotice('')
    const context = { entryId: entry.id }
    const scope = { kind: 'entry' as const, entryId: entry.id }
    if (!services.sessions) {
      try {
        const res = await api.conversationContext(context)
        setFallback({
          title: res?.title || '收藏分析',
          card: res?.card || '',
          completeness: res?.completeness || '',
        })
      } catch (err) {
        setAnalysisError(errorMessage(err))
      }
      setAnalysisBusy(false)
      return
    }
    try {
      const res = await openNativeConversation({
        api,
        sessions: services.sessions,
        uiWorkspace: services.uiWorkspace,
        context,
        scope,
        mode,
      })
      setAnalysisBusy(false)
      await onChanged()
      reload()
      const notices: string[] = []
      if (res.notice) notices.push(res.notice)
      if (!res.opened) {
        notices.push(
          `已创建并关联 DSH 对话「${res.title}」，但当前界面无法自动打开。请在 DSH 对话列表中找到它（会话 ${res.sessionId}）。`,
        )
      }
      setSessionNotice(notices.join(' '))
    } catch (err) {
      setAnalysisBusy(false)
      setAnalysisError(errorMessage(err))
    }
  }

  const continueAnalysis = (): void => {
    const target = conversations[0]
    setAnalysisError('')
    setSessionNotice('')
    if (!target) {
      void startConversation('analyze')
      return
    }
    if (!services.uiWorkspace || typeof services.uiWorkspace.openSession !== 'function') {
      if (services.sessions) {
        setSessionNotice(
          `已有关联对话「${target.title}」，但当前界面无法自动打开。请在 DSH 对话列表中打开它（会话 ${target.sessionId}）。`,
        )
      } else {
        void startConversation('analyze')
      }
      return
    }
    try {
      services.uiWorkspace.openSession(target.sessionId)
    } catch (err) {
      setAnalysisError(errorMessage(err))
    }
  }

  const openRelatedConversation = (link: ConversationLink): void => {
    setSessionNotice('')
    if (!services.uiWorkspace || typeof services.uiWorkspace.openSession !== 'function') {
      setSessionNotice(`当前界面无法自动打开对话「${link.title}」，请在 DSH 对话列表中找到它（会话 ${link.sessionId}）。`)
      return
    }
    try {
      services.uiWorkspace.openSession(link.sessionId)
    } catch {
      setSessionNotice(`无法打开对话「${link.title}」：原对话可能已被删除或暂不可用，但收藏条目不受影响。`)
    }
  }

  const scrollToRelated = (): void => {
    try {
      const el = relatedRef.current
      if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'start' })
    } catch {
      // ignore
    }
  }

  const copyFallback = async (): Promise<void> => {
    if (!fallback) return
    const text = [fallback.title, fallback.completeness, fallback.card].filter((part) => typeof part === 'string' && part !== '').join('\n\n')
    const ok = await copyText(text)
    setFallbackCopy(ok ? 'ok' : 'error')
  }

  // ---- tag actions ----
  const removeTag = async (tagId: string): Promise<void> => {
    if (!entry || tagActionBusy) return
    setTagActionBusy(true)
    setTagBusyId(tagId)
    try {
      await api.removeEntryTag(entry.id, tagId)
      await props.onChanged()
      reload()
      props.notify('ok', '已从这条收藏移除标签（可在「已移除」中恢复）')
    } catch (err) {
      props.notify('error', errorMessage(err))
    } finally {
      setTagActionBusy(false)
      setTagBusyId(null)
    }
  }

  const restoreTag = async (tagId: string): Promise<void> => {
    if (!entry || tagActionBusy) return
    setTagActionBusy(true)
    setTagBusyId(tagId)
    try {
      await api.restoreEntryTag(entry.id, tagId)
      await props.onChanged()
      reload()
      props.notify('ok', '已恢复标签')
    } catch (err) {
      props.notify('error', errorMessage(err))
    } finally {
      setTagActionBusy(false)
      setTagBusyId(null)
    }
  }

  const regenerateTags = async (): Promise<void> => {
    if (!entry || tagActionBusy) return
    setTagActionBusy(true)
    try {
      await api.regenerateEntryTags(entry.id)
      await props.onChanged()
      reload()
      props.notify('info', '已开始重新整理 AI 标签')
    } catch (err) {
      props.notify('error', errorMessage(err))
      reload()
    } finally {
      setTagActionBusy(false)
    }
  }

  // ---- derived data for rendering ----
  const categoryPath = entry
    ? detail !== null && detail.categories.length > 0
      ? detail.categories.map((category) => category.name).join('、')
      : '未归类'
    : ''
  const metaBits: React.ReactNode[] = []
  if (entry) {
    metaBits.push(<span key="platform">{platformLabel(entry.platform)}</span>)
    metaBits.push(<span key="author">{detail?.creator?.name ?? entry.authorName ?? '未知博主'}</span>)
    metaBits.push(
      <button
        key="category"
        type="button"
        className="mcb-inlinebtn"
        onClick={() => setCategoryOpen(true)}
        title="更改分类"
        aria-label={`更改分类（当前：${categoryPath}）`}
      >
        {categoryPath} ⌄
      </button>,
    )
    if (entry.publishedAt && formatDate(entry.publishedAt)) metaBits.push(<span key="published">发布 {formatDate(entry.publishedAt)}</span>)
    if (typeof entry.durationSeconds === 'number' && formatDuration(entry.durationSeconds)) {
      metaBits.push(<span key="duration">时长 {formatDuration(entry.durationSeconds)}</span>)
    }
    metaBits.push(<span key="collected">收藏于 {formatDateTime(entry.collectedAt) || entry.collectedAt}</span>)
    if (entry.sourceStatus === 'unavailable') metaBits.push(<span key="src" className="mcb-chip" data-tone="warn">原视频已不可访问</span>)
    if (entry.sourceStatus === 'saved') metaBits.push(<span key="saved" className="mcb-chip">仅保存了链接</span>)
  }
  const activePres = activePresentation(entry)
  const rawTitle = entry?.title?.trim() ?? ''
  const shownTitle = entry ? entryTitle(entry) : ''
  const presentation = entry?.presentation
  const canPresent = entry ? needsPresentation(entry.title) || activePres !== undefined || presentation !== undefined : false
  const captionDiffers = rawTitle !== '' && rawTitle !== shownTitle

  const tagState = entry?.tagState
  const activeTagItems = (entry?.tags ?? []).flatMap((binding) => {
    const tag = tags.find((item) => item.id === binding.tagId)
    if (tag === undefined) return []
    return [{ tag, origins: [...new Set(binding.origins.map((origin) => origin.kind))], evidence: binding.origins.find((origin) => origin.kind === 'ai' && origin.evidence !== undefined)?.evidence }]
  })
  const removedTagItems = (entry?.removedTags ?? []).flatMap((item) => {
    const tag = tags.find((candidate) => candidate.id === item.tagId)
    return tag === undefined ? [] : [{ tag, origins: [...new Set(item.origins.map((origin) => origin.kind))] }]
  })
  const transcriptReady = entry?.transcript?.state === 'ready' && (entry.transcript.text ?? '').trim() !== ''
  let tagEmptyText = '还没有标签。'
  if (transcriptReady && (tagState === undefined || tagState.status === 'stale')) {
    tagEmptyText = tagState?.status === 'stale' ? '文字稿已更新，旧 AI 标签待刷新。' : '还没有生成 AI 标签，可以点「重新生成」。'
  } else if (tagState?.status === 'waiting-transcript') {
    tagEmptyText = '文字稿就绪后会自动整理 AI 标签；话题标签仍可从原始文案中提取。'
  } else if (tagState?.status === 'blocked-transcript') {
    tagEmptyText = '文字稿暂不可用，无法整理 AI 标签。可先到「文字稿」页查看原因并重试。'
  } else if (tagState?.status === 'queued' || tagState?.status === 'running') {
    tagEmptyText = '正在整理 AI 标签…'
  } else if (tagState?.status === 'unavailable') {
    tagEmptyText =
      tagState.reason === 'disabled'
        ? '自动整理 AI 标签已关闭；可手动重新生成，或在设置中打开自动整理。'
        : '没有可用模型，暂时不能生成 AI 标签；请先配置 DSH 模型。'
  } else if (tagState?.status === 'failed') {
    tagEmptyText = `AI 标签整理失败：${tagState.error?.message ?? '请稍后重试'}`
  } else if (tagState?.status === 'empty') {
    tagEmptyText = '这次没有找到合适的标签。'
  } else if (tagState?.status === 'ready' && (tagState.generatedCount ?? 0) > 0) {
    tagEmptyText = `AI 生成了 ${tagState.generatedCount} 个标签，均已移除；可在下方恢复。`
  }
  let tagStateText = ''
  if (tagState?.status === 'ready' || tagState?.status === 'empty' || tagState?.status === 'stale') {
    const version = tagState.transcriptVersion !== undefined ? `文字稿 v${tagState.transcriptVersion}` : '文字稿'
    const when = tagState.generatedAt ? ` · ${formatDateTime(tagState.generatedAt) || tagState.generatedAt}` : ''
    tagStateText = `AI 标签基于${version} · ${tagState.modelLabel ?? 'AI'}${when}${tagState.status === 'stale' ? ' · 已过期' : ''}${tagState.truncated === true ? ' · 文字稿仅取前段' : ''}`
  } else if (tagState?.status === 'failed' && tagState.error?.hint) {
    tagStateText = tagState.error.hint
  }
  const tagSection = entry ? (
    <div className="mcb-detail-tags" aria-label="标签">
      <div className="mcb-detail-tags-head">
        <span className="mcb-field-label">标签</span>
        <div className="mcb-detail-tags-list">
          {activeTagItems.length === 0 ? <span className="mcb-hint-text">{tagEmptyText}</span> : null}
          {activeTagItems.map(({ tag, origins, evidence }) => (
            <span
              key={tag.id}
              className="mcb-tagpill"
              data-source={origins.includes('ai') && origins.includes('caption') ? 'both' : origins.includes('ai') ? 'ai' : 'caption'}
              title={evidence !== undefined ? `AI 依据：${evidence}` : origins.includes('caption') ? '来自原始文案的话题标签' : undefined}
            >
              <span aria-hidden="true">{tagOriginPrefix(origins)}</span>
              <span>{tag.name}</span>
              <button
                type="button"
                className="mcb-tagx"
                aria-label={`移除标签：${tag.name}`}
                title="从这条收藏移除（可恢复）"
                disabled={tagActionBusy}
                onClick={() => void removeTag(tag.id)}
              >
                ×
              </button>
            </span>
          ))}
          {transcriptReady && props.modelAvailable !== false ? (
            <button
              type="button"
              className="mcb-textbtn"
              disabled={tagActionBusy || tagState?.status === 'queued' || tagState?.status === 'running'}
              onClick={() => void regenerateTags()}
            >
              {tagActionBusy ? '整理中…' : '重新生成'}
            </button>
          ) : null}
          {props.modelAvailable === false ? (
            <button type="button" className="mcb-textbtn" onClick={() => props.onOpenSettings('models')}>
              去配置模型
            </button>
          ) : null}
        </div>
      </div>
      {tagStateText !== '' ? <p className="mcb-hint-text">{tagStateText}</p> : null}
      {removedTagItems.length > 0 ? (
        <div className="mcb-removed-tags">
          <button type="button" className="mcb-textbtn" aria-expanded={removedTagsOpen} onClick={() => setRemovedTagsOpen((value) => !value)}>
            {removedTagsOpen ? '收起' : `已移除 ${removedTagItems.length} 个`}
          </button>
          {removedTagsOpen
            ? removedTagItems.map(({ tag, origins }) => (
                <span key={tag.id} className="mcb-tagpill" data-source="removed">
                  <span aria-hidden="true">{tagOriginPrefix(origins)}</span>
                  <span>{tag.name}</span>
                  <button
                    type="button"
                    className="mcb-textbtn mcb-btn-sm"
                    disabled={tagActionBusy && tagBusyId === tag.id}
                    onClick={() => void restoreTag(tag.id)}
                  >
                    恢复
                  </button>
                </span>
              ))
            : null}
        </div>
      ) : null}
    </div>
  ) : null

  const moreItems: MenuItemDef[] = [
    { key: 'new', label: '开始新对话', onSelect: () => void startConversation('analyze') },
    { key: 'ask', label: '就这条视频提问…', onSelect: () => void startConversation('ask') },
    { key: 'related', label: '查看相关分析', onSelect: scrollToRelated },
    { key: 'category', label: '更改分类', onSelect: () => setCategoryOpen(true), separatorBefore: true },
    {
      key: 'refresh',
      label: refreshState === 'busy' ? '刷新内容中…' : '刷新内容',
      onSelect: () => void refresh(['info', 'transcript', 'tags', 'comments', 'suggest']),
      disabled: refreshState === 'busy',
    },
    { key: 'md', label: markdownState === 'ok' ? '复制为 Markdown ✓' : '复制为 Markdown', onSelect: () => void copyMarkdown() },
    {
      key: 'dismiss',
      label: '忽略这条分类建议',
      onSelect: () => void dismiss(),
      disabled: suggestBusy || entry?.suggestion?.status !== 'ready',
      separatorBefore: true,
    },
    {
      key: 'delete',
      label: '删除这条收藏…',
      onSelect: () => {
        setDeleteError('')
        setDeleteOpen(true)
      },
      danger: true,
      separatorBefore: true,
    },
  ]

  // ---- transcript tab ----
  const renderTranscript = (): React.ReactElement => {
    if (!entry) return <React.Fragment />
    const transcript = entry.transcript
    const tState = entry.status?.transcript ?? transcript?.state
    const failure: Failure | undefined = transcript?.error
    const paragraphs =
      transcript?.paragraphs && transcript.paragraphs.length > 0
        ? transcript.paragraphs
        : transcript && transcript.text
          ? [{ text: transcript.text }]
          : []
    const fullText = transcript ? transcript.text || paragraphs.map((p) => p.text).join('\n\n') : ''
    if (transcript?.state === 'ready' && paragraphs.length > 0) {
      const source = transcriptSourceLabel(transcript)
      const matchCount = find.trim() !== '' ? highlightRanges(fullText, find).length : 0
      return (
        <React.Fragment>
          <div className="mcb-txmeta">
            <span className="mcb-txsource">{source}</span>
            <button
              type="button"
              className="mcb-btn mcb-btn-sm"
              disabled={fullText === ''}
              onClick={() => void copyTranscript(fullText)}
            >
              {transcriptCopy === 'ok' ? '已复制全文' : '复制全文'}
            </button>
          </div>
          {transcript.source === 'speech-transcription' ? (
            <p className="mcb-txwarning">由语音自动转写，可能存在错字。</p>
          ) : null}
          {transcript.hotwordPlan !== undefined && transcript.hotwordPlan.count > 0 ? (
            <p
              className="mcb-hint-text"
              data-testid="hotword-plan-summary"
              title={transcript.hotwordPlan.terms.map((item) => `${item.term}(${item.weight})`).join('、')}
            >
              自动热词：本次已应用 {transcript.hotwordPlan.count} 个（
              {transcript.hotwordPlan.generatedBy === 'rules+llm' ? '规则 + 模型自动生成' : '规则自动生成'}
              ，无需手工配置）
            </p>
          ) : null}
          {typeof transcript.version === 'number' && transcript.version > 1 ? (
            <p className="mcb-hint-text">当前为第 {transcript.version} 版文字稿。</p>
          ) : null}
          <div className="mcb-findrow">
            <input
              className="mcb-input"
              value={find}
              onChange={(event) => setFind(event.target.value)}
              placeholder="在文字稿中查找…"
              aria-label="在文字稿中查找"
            />
            {find.trim() !== '' ? (
              <span className="mcb-findcount">{matchCount > 0 ? `${matchCount} 处匹配` : '没有匹配'}</span>
            ) : null}
          </div>
          <div className="mcb-transcript">
            {paragraphs.map((paragraph, index) => {
              const hit =
                focusHint &&
                focusHint.field === 'transcript' &&
                typeof focusHint.paragraphIndex === 'number' &&
                focusHint.paragraphIndex === index
              const time =
                typeof paragraph.startSeconds === 'number' && Number.isFinite(paragraph.startSeconds)
                  ? formatSeconds(paragraph.startSeconds)
                  : ''
              return (
                <p key={index} className="mcb-para" data-hit={hit ? 'true' : undefined} data-para-index={index}>
                  {time ? <span className="mcb-para-time">{time}</span> : null}
                  <span className="mcb-para-text">
                    <HighlightedText text={paragraph.text} query={find} />
                  </span>
                </p>
              )
            })}
          </div>
        </React.Fragment>
      )
    }
    if (tState === 'queued' || tState === 'running') {
      return (
        <div className="mcb-callout">
          <span className="mcb-callout-title">{tState === 'queued' ? '文字稿排队中' : '正在获取文字稿…'}</span>
          <p className="mcb-hint-text">完成后正文会出现在这里。可以先看其他内容，或在「我的笔记」里写点什么。</p>
          <div className="mcb-banner-strip" aria-hidden="true" />
        </div>
      )
    }
    if (tState === 'failed' || tState === 'unavailable') {
      const toSettings = nextActionToSettings(failure?.nextAction)
      return (
        <div className="mcb-callout" data-tone="warn">
          <span className="mcb-callout-title">文字稿暂不可用</span>
          <p className="mcb-hint-text">
            {failure?.message ||
              (tState === 'unavailable'
                ? '当前没有可用的文字稿来源：平台字幕不可用，语音转写也未配置或暂不可用。'
                : '获取文字稿时出了问题，尚未生成正文。')}
          </p>
          {failure?.hint ? <p className="mcb-hint-text">建议：{failure.hint}</p> : null}
          <div className="mcb-callout-actions">
            <button
              type="button"
              className="mcb-btn mcb-btn-primary mcb-btn-sm"
              disabled={refreshState === 'busy'}
              onClick={() => void refresh(['transcript'])}
            >
              重新获取文字稿
            </button>
            <button type="button" className="mcb-btn mcb-btn-sm" onClick={() => onOpenSettings(toSettings ?? 'collection')}>
              去检查转写设置
            </button>
          </div>
          <p className="mcb-hint-text">文字稿未生成不影响已保存的链接与笔记。</p>
        </div>
      )
    }
    if (transcript?.state === 'ready' && paragraphs.length === 0) {
      return (
        <div className="mcb-callout">
          <span className="mcb-callout-title">文字稿正文为空</span>
          <p className="mcb-hint-text">这条收藏的文字稿状态是已就绪，但没有可显示的正文。可以重新获取一次。</p>
          <div className="mcb-callout-actions">
            <button type="button" className="mcb-btn mcb-btn-sm" disabled={refreshState === 'busy'} onClick={() => void refresh(['transcript'])}>
              重新获取文字稿
            </button>
          </div>
        </div>
      )
    }
    return (
      <div className="mcb-callout">
        <span className="mcb-callout-title">还没有可阅读的文字稿</span>
        <p className="mcb-hint-text">{failure?.message || '这条收藏的文字稿尚未生成。可以获取一次，或先去写笔记。'}</p>
        <div className="mcb-callout-actions">
          <button type="button" className="mcb-btn mcb-btn-sm" disabled={refreshState === 'busy'} onClick={() => void refresh(['transcript'])}>
            获取文字稿
          </button>
        </div>
      </div>
    )
  }

  // ---- comments tab ----
  const renderComments = (): React.ReactElement => {
    if (!entry || !detail) return <React.Fragment />
    const snapshot = latestCommentSnapshot(detail)
    const cState: CommentsState | undefined = entry.status?.comments ?? (snapshot ? 'ready' : 'queued')
    const unsupported = cState === 'unsupported' || cState === 'unconfigured'
    const items = snapshot ? (snapshot.items ?? []).slice(0, 10) : []
    const tasksSorted = (detail.tasks ?? [])
      .slice()
      .sort((a, b) => (Date.parse(b.updatedAt || '') || 0) - (Date.parse(a.updatedAt || '') || 0))
    let commentFailure: Failure | undefined
    for (const task of tasksSorted) {
      const step = (task.steps ?? []).slice().reverse().find((s) => s.key === 'comments' && s.error)
      if (step?.error) {
        commentFailure = step.error
        break
      }
    }
    const refreshButton = (
      <button
        type="button"
        className="mcb-btn mcb-btn-sm"
        disabled={refreshState === 'busy'}
        onClick={() => void refresh(['comments'])}
      >
        <IconRefresh size={13} /> {refreshState === 'busy' ? '刷新中…' : snapshot ? '刷新评论' : '获取评论'}
      </button>
    )
    return (
      <React.Fragment>
        {snapshot ? (
          <div className="mcb-comments-head">
            <div className="mcb-comments-meta">
              <strong>{snapshot.sortLabel || '按平台热门排序'}</strong> · 采集于{' '}
              {formatDateTimeShort(snapshot.collectedAt) || snapshot.collectedAt}
              {snapshot.providerLabel ? ` · ${snapshot.providerLabel}` : ''}
              <br />
              当前可见 {typeof snapshot.totalVisible === 'number' ? snapshot.totalVisible : items.length} 条
              {items.length > 0 ? `（展示前 ${items.length} 条）` : ''}
            </div>
            {!unsupported ? refreshButton : null}
          </div>
        ) : null}
        {snapshot ? (
          <div>
            <button
              type="button"
              className="mcb-more-note"
              aria-expanded={showHeatNote}
              onClick={() => setShowHeatNote((value) => !value)}
            >
              热度口径说明
            </button>
            {showHeatNote ? (
              <p className="mcb-hint-text" style={{ marginTop: 4 }}>
                「采集时前 10 条热门评论」是抓取当时平台可见的顶层评论快照，按上方标注的排序口径排列；回复数只是可见指标，不参与重排。置顶评论只有按同一口径进入前 10 才展示并标注「作者置顶」。它只是一次采集的样本，不代表全部观众。
              </p>
            ) : null}
          </div>
        ) : null}
        {snapshot && unsupported ? (
          <div className="mcb-callout">
            <span className="mcb-callout-title">当前没有可用的评论采集能力</span>
            <p className="mcb-hint-text">下面显示的是此前成功采集并保留下来的评论快照。</p>
            <div className="mcb-callout-actions">
              <button type="button" className="mcb-btn mcb-btn-sm" onClick={() => onOpenSettings('collection')}>
                去设置查看采集能力
              </button>
            </div>
          </div>
        ) : null}
        {!snapshot && unsupported ? (
          <div className="mcb-callout">
            <span className="mcb-callout-title">当前没有可用的评论采集能力</span>
            <p className="mcb-hint-text">
              内置采集暂不提供热门评论，所以这里不是「0 条评论」。可在设置中配置声明支持评论采集的服务后再刷新。
            </p>
            <div className="mcb-callout-actions">
              <button type="button" className="mcb-btn mcb-btn-sm" onClick={() => onOpenSettings('collection')}>
                去设置查看采集能力
              </button>
            </div>
          </div>
        ) : null}
        {!snapshot && (cState === 'queued' || cState === 'running') ? (
          <div className="mcb-callout">
            <span className="mcb-callout-title">正在采集热门评论…</span>
            <p className="mcb-hint-text">完成后会显示按平台口径排序的评论快照。</p>
            <div className="mcb-banner-strip" aria-hidden="true" />
          </div>
        ) : null}
        {!snapshot && cState === 'empty' ? (
          <div className="mcb-callout">
            <span className="mcb-callout-title">当前没有可见评论</span>
            <p className="mcb-hint-text">采集成功，但这条视频下暂时没有可展示的顶层评论。</p>
            <div className="mcb-callout-actions">{refreshButton}</div>
          </div>
        ) : null}
        {!snapshot && cState === 'failed' ? (
          <div className="mcb-callout" data-tone="warn">
            <span className="mcb-callout-title">热门评论采集失败</span>
            <p className="mcb-hint-text">{commentFailure?.message || '这次没有采集到热门评论，还没有成功过的快照。'}</p>
            {commentFailure?.hint ? <p className="mcb-hint-text">建议：{commentFailure.hint}</p> : null}
            <div className="mcb-callout-actions">
              {refreshButton}
              <button type="button" className="mcb-btn mcb-btn-sm" onClick={() => onOpenSettings('collection')}>
                去设置检查采集能力
              </button>
            </div>
          </div>
        ) : null}
        {!snapshot && !unsupported && cState !== 'queued' && cState !== 'running' && cState !== 'empty' && cState !== 'failed' ? (
          <div className="mcb-callout">
            <span className="mcb-callout-title">还没有评论快照</span>
            <p className="mcb-hint-text">这条收藏还没有采集过热门评论。</p>
            <div className="mcb-callout-actions">{refreshButton}</div>
          </div>
        ) : null}
        {snapshot && cState === 'failed' ? (
          <div className="mcb-callout" data-tone="warn">
            <span className="mcb-callout-title">最近一次刷新失败，仍显示上次成功的快照</span>
            <p className="mcb-hint-text">{commentFailure?.message || '刷新热门评论时出了问题。'}</p>
            {commentFailure?.hint ? <p className="mcb-hint-text">建议：{commentFailure.hint}</p> : null}
            <div className="mcb-callout-actions">{refreshButton}</div>
          </div>
        ) : null}
        {snapshot && (cState === 'queued' || cState === 'running') ? (
          <p className="mcb-hint-text">正在刷新热门评论，下面仍是上次成功的快照。</p>
        ) : null}
        {items.length > 0 ? (
          <div>
            {items.map((item, index) => {
              const rank = typeof item.rank === 'number' ? item.rank : index + 1
              const long = (item.text ?? '').length > 140 || (item.text ?? '').split('\n').length > 4
              const open = expandedComments[rank] === true
              const hit =
                focusHint && focusHint.field === 'comments' && typeof focusHint.commentRank === 'number' && focusHint.commentRank === rank
              const highlightQuery = focusHint && focusHint.field === 'comments' ? focusHint.query : ''
              return (
                <div key={rank + '-' + index} className="mcb-comment" data-hit={hit ? 'true' : undefined} data-comment-rank={rank}>
                  <span className="mcb-rank">{rank}</span>
                  <div className="mcb-comment-main">
                    <p className="mcb-comment-text" data-clamped={long && !open ? 'true' : undefined}>
                      <HighlightedText text={item.text ?? ''} query={highlightQuery} />
                    </p>
                    {long ? (
                      <div>
                        <button
                          type="button"
                          className="mcb-textbtn"
                          aria-expanded={open}
                          onClick={() => setExpandedComments((prev) => ({ ...prev, [rank]: !open }))}
                        >
                          {open ? '收起' : '展开全文'}
                        </button>
                      </div>
                    ) : null}
                    <div className="mcb-comment-meta">
                      {item.pinned ? <span className="mcb-pinned">作者置顶</span> : null}
                      {item.author ? <span className="mcb-comment-author">{item.author}</span> : null}
                      {item.likesText ? <span>赞 {item.likesText}</span> : null}
                      {item.repliesText ? <span>回复 {item.repliesText}</span> : null}
                      {item.publishedAt && formatDate(item.publishedAt) ? <span>{formatDate(item.publishedAt)}</span> : null}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        ) : null}
        {snapshot && items.length === 0 ? (
          <div className="mcb-callout">
            <span className="mcb-callout-title">当前没有可见评论</span>
            <p className="mcb-hint-text">这份快照里没有可展示的评论条目。</p>
            <div className="mcb-callout-actions">{refreshButton}</div>
          </div>
        ) : null}
        {snapshot?.note ? <p className="mcb-hint-text">说明：{snapshot.note}</p> : null}
      </React.Fragment>
    )
  }

  // ---- notes tab ----
  const renderNotes = (): React.ReactElement => {
    const savedTime = savedAt ? formatDateTime(savedAt).slice(-5) : ''
    return (
      <React.Fragment>
        <div className="mcb-note-head">
          <span className="mcb-note-hint">只保存在本机，与文字稿分开；刷新或重新转写不会覆盖。</span>
          <span className="mcb-savestate" data-tone={saveState === 'error' ? 'error' : undefined} role="status">
            {saveState === 'error' ? (
              <React.Fragment>
                <span>保存失败{saveError ? `：${saveError}` : ''}</span>
                <button type="button" className="mcb-textbtn" onClick={() => void doSaveRef.current(entryId, draftRef.current)}>
                  重试
                </button>
              </React.Fragment>
            ) : saveState === 'pending' || saveState === 'saving' ? (
              '保存中…'
            ) : savedTime ? (
              `已保存 ${savedTime}`
            ) : (
              '已保存'
            )}
          </span>
        </div>
        <textarea
          className="mcb-textarea mcb-notes-area"
          value={draft}
          onChange={(event) => changeNote(event.target.value)}
          placeholder="写一点为什么收藏、之后想回看什么…（自动保存）"
          aria-label="我的笔记"
          spellCheck={false}
        />
      </React.Fragment>
    )
  }

  // ---- body ----
  let body: React.ReactNode
  if (phase === 'loading') {
    body = <div className="mcb-loading">正在读取这条收藏…</div>
  } else if (phase === 'missing') {
    body = (
      <div className="mcb-empty">
        <p className="mcb-empty-title">原收藏已删除</p>
        <p className="mcb-empty-desc">这条收藏已经不在资料库里，可能已被删除。DSH 里已有的分析对话仍会保留。</p>
        <div className="mcb-empty-actions">
          <button type="button" className="mcb-btn mcb-btn-primary" onClick={onClose}>
            返回列表
          </button>
        </div>
      </div>
    )
  } else if (phase === 'error' && !detail) {
    body = (
      <div className="mcb-callout" data-tone="error">
        <span className="mcb-callout-title">读取这条收藏失败</span>
        <p className="mcb-error-text" role="alert">
          {loadError || '请稍后重试。'}
        </p>
        <div className="mcb-callout-actions">
          <button type="button" className="mcb-btn mcb-btn-primary mcb-btn-sm" onClick={reload}>
            重试
          </button>
          <button type="button" className="mcb-btn mcb-btn-sm" onClick={onClose}>
            返回列表
          </button>
        </div>
      </div>
    )
  } else if (detail && entry) {
    const snapshot = latestCommentSnapshot(detail)
    const commentCount = snapshot ? (snapshot.items ?? []).length : undefined
    let infoFailure: Failure | undefined
    if (entry.status?.info === 'failed') {
      const tasksSorted = (detail.tasks ?? [])
        .slice()
        .sort((a, b) => (Date.parse(b.updatedAt || '') || 0) - (Date.parse(a.updatedAt || '') || 0))
      for (const task of tasksSorted) {
        const step = (task.steps ?? []).slice().reverse().find((s) => s.key === 'fetch-info' && s.error)
        if (step?.error) {
          infoFailure = step.error
          break
        }
      }
    }
    body = (
      <React.Fragment>
        {loadError ? (
          <div className="mcb-callout" data-tone="warn">
            <span>刷新详情失败：{loadError}（仍显示上次读取的内容）</span>
            <div className="mcb-callout-actions">
              <button type="button" className="mcb-btn mcb-btn-sm" onClick={reload}>
                重试
              </button>
            </div>
          </div>
        ) : null}
        {actionError ? (
          <div className="mcb-callout" data-tone="error">
            <p className="mcb-error-text" role="alert">
              {actionError}
            </p>
          </div>
        ) : null}
        {refreshMsg ? (
          <p className={refreshState === 'error' ? 'mcb-error-text' : 'mcb-hint-text'} role="status">
            {refreshMsg}
          </p>
        ) : null}
        {entry.status?.info === 'failed' ? (
          <div className="mcb-callout" data-tone="warn" data-testid="info-failure">
            <span className="mcb-callout-title">视频信息没有读取成功</span>
            <p className="mcb-hint-text">
              {infoFailure?.message || '这条收藏目前只保存了链接，暂时读不到标题、作者和媒体地址。'}
            </p>
            {infoFailure?.hint ? <p className="mcb-hint-text">建议：{infoFailure.hint}</p> : null}
            <div className="mcb-callout-actions">
              <button
                type="button"
                className="mcb-btn mcb-btn-sm"
                disabled={refreshState === 'busy'}
                onClick={() => void refresh(['info'])}
              >
                重新获取视频信息
              </button>
            </div>
          </div>
        ) : null}
        {fallback ? (
          <div className="mcb-callout" role="status">
            <span className="mcb-callout-title">当前无法打开 DSH 原生对话，但可以先复制资料卡</span>
            <p className="mcb-hint-text">
              没有检测到 DSH 会话服务。复制下面的资料卡内容，在任意 DSH 对话里粘贴使用即可：
            </p>
            <p className="mcb-hint-text">{fallback.completeness}</p>
            <pre className="mcb-pre">{fallback.card}</pre>
            <div className="mcb-callout-actions">
              <button type="button" className="mcb-btn mcb-btn-primary mcb-btn-sm" onClick={() => void copyFallback()}>
                {fallbackCopy === 'ok' ? '已复制资料卡' : '复制资料卡'}
              </button>
              <button type="button" className="mcb-btn mcb-btn-sm" onClick={() => setFallback(null)}>
                关闭
              </button>
            </div>
          </div>
        ) : null}
        {sessionNotice ? (
          <div className="mcb-callout" role="status">
            <p className="mcb-hint-text">{sessionNotice}</p>
            <div className="mcb-callout-actions">
              <button type="button" className="mcb-btn mcb-btn-sm" onClick={() => setSessionNotice('')}>
                知道了
              </button>
            </div>
          </div>
        ) : null}
        <SuggestionRow
          suggestion={entry.suggestion}
          busy={suggestBusy}
          onAdopt={() => void adopt()}
          onRegenerate={() => void regenerate()}
          onChangeCategory={() => setCategoryOpen(true)}
          onDismiss={() => void dismiss()}
        />
        {captionDiffers ? (
          <div className="mcb-origin">
            <button
              type="button"
              className="mcb-origin-toggle"
              aria-expanded={rawOpen}
              onClick={() => setRawOpen((value) => !value)}
            >
              <span className="mcb-origin-label">原始文案</span>
              <span className="mcb-origin-count">{textLength(rawTitle)} 字</span>
              <span className="mcb-origin-action">{rawOpen ? '收起' : '展开全文'}</span>
            </button>
            {rawOpen ? (
              <div className="mcb-origin-text" data-testid="original-caption">
                {rawTitle}
              </div>
            ) : null}
          </div>
        ) : null}
        <div className="mcb-tabs" role="tablist" aria-label="收藏内容">
          <button
            type="button"
            role="tab"
            id="mcb-tab-transcript"
            aria-selected={tab === 'transcript'}
            className="mcb-tab"
            onClick={() => setTab('transcript')}
          >
            文字稿
          </button>
          <button
            type="button"
            role="tab"
            id="mcb-tab-comments"
            aria-selected={tab === 'comments'}
            className="mcb-tab"
            onClick={() => setTab('comments')}
          >
            热门评论
            {typeof commentCount === 'number' ? <span className="mcb-tab-count">{commentCount}</span> : null}
          </button>
          <button
            type="button"
            role="tab"
            id="mcb-tab-notes"
            aria-selected={tab === 'notes'}
            className="mcb-tab"
            onClick={() => setTab('notes')}
          >
            我的笔记
          </button>
        </div>
        <div className="mcb-tabpanel" role="tabpanel" aria-labelledby={'mcb-tab-' + tab}>
          {tab === 'transcript' ? renderTranscript() : tab === 'comments' ? renderComments() : renderNotes()}
        </div>
        <div className="mcb-related" ref={relatedRef}>
          <p className="mcb-related-title">相关分析对话</p>
          {conversations.length === 0 ? (
            <p className="mcb-hint-text">还没有关联的 DSH 对话。点「让 DSH 分析」会打开一段真正的 DSH 原生对话。</p>
          ) : (
            conversations.map((link) => (
              <div className="mcb-related-item" key={link.id}>
                <div className="mcb-related-name">{link.title || '收藏分析'}</div>
                <div className="mcb-related-side">
                  <span className="mcb-related-date">{formatDateTimeShort(link.lastOpenedAt || link.createdAt)}</span>
                  {services.uiWorkspace ? (
                    <button type="button" className="mcb-textbtn" onClick={() => openRelatedConversation(link)}>
                      打开
                    </button>
                  ) : (
                    <span className="mcb-related-unavailable">原对话不可用</span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </React.Fragment>
    )
  } else {
    body = <div className="mcb-loading">这条收藏暂时无法显示。</div>
  }

  return (
    <aside
      className="mcb-detail"
      data-expanded={expanded ? 'true' : undefined}
      aria-label="收藏详情"
      onClick={(event) => event.stopPropagation()}
    >
      <div className="mcb-detail-head">
        <div className="mcb-detail-toprow">
          <div className="mcb-detail-toprow-left">
            <button type="button" className="mcb-btn mcb-btn-ghost mcb-btn-sm mcb-detail-back" onClick={onClose}>
              <IconArrowLeft size={14} /> 返回列表
            </button>
            <span className="mcb-detail-eyebrow" aria-hidden="true">READING  /  资料库</span>
          </div>
          <div className="mcb-detail-toprow-right">
            <button
              type="button"
              className="mcb-iconbtn"
              aria-label={expanded ? '收起阅读' : '展开阅读'}
              title={expanded ? '收起阅读' : '展开阅读'}
              aria-pressed={expanded}
              onClick={props.onToggleExpanded}
            >
              {expanded ? <IconCollapse size={16} /> : <IconExpand size={16} />}
            </button>
            <button type="button" className="mcb-iconbtn" aria-label="关闭详情" title="关闭详情 (Esc)" onClick={onClose}>
              <IconClose />
            </button>
          </div>
        </div>
        {entry ? (
          <React.Fragment>
            <h2 className="mcb-detail-title">{shownTitle}</h2>
            {activePres?.summary ? <p className="mcb-detail-summary">{activePres.summary}</p> : null}
            {canPresent ? (
              <div className="mcb-presentation-row">
                {activePres ? <span className="mcb-ai-chip">AI 提炼</span> : null}
                <span className="mcb-presentation-note">
                  {activePres
                    ? `基于原始文案${activePres.sourceTruncated ? '（仅取前 4000 字）' : ''} · ${activePres.modelLabel}`
                    : presentation?.status === 'generating'
                      ? '正在提炼标题与摘要…'
                      : presentation?.status === 'failed'
                        ? 'AI 提炼暂不可用，已先显示短标题。'
                        : presentation !== undefined
                          ? '原始文案已更新，可重新提炼标题与摘要。'
                          : '原始文案较长，可提炼短标题与摘要。'}
                </span>
                <button
                  type="button"
                  className="mcb-textbtn"
                  disabled={presentationBusy || presentation?.status === 'generating'}
                  onClick={() => void regeneratePresentation()}
                >
                  {presentation?.status === 'generating'
                    ? '提炼中…'
                    : presentation === undefined
                      ? '提炼标题与摘要'
                      : '重新提炼'}
                </button>
              </div>
            ) : null}
            {presentationError ? (
              <p className="mcb-error-text" role="alert">
                {presentationError}
              </p>
            ) : null}
            <div className="mcb-detail-meta">
              {metaBits}
              <a href={entry.url} target="_blank" rel="noreferrer noopener">
                原文链接 <IconExternal size={12} />
              </a>
            </div>
            {tagSection}
            <div className="mcb-detail-actions">
              <button
                type="button"
                className="mcb-btn"
                disabled={analysisBusy}
                onClick={() => (conversations.length > 0 ? continueAnalysis() : void startConversation('analyze'))}
              >
                <IconChat size={14} />
                {analysisBusy ? '正在打开对话…' : conversations.length > 0 ? '继续分析' : '让 DSH 分析'}
              </button>
              <button
                type="button"
                className="mcb-iconbtn mcb-star"
                data-on={entry.starred ? 'true' : undefined}
                aria-label={entry.starred ? '取消星标' : '加星标'}
                aria-pressed={entry.starred}
                title={entry.starred ? '取消星标' : '加星标'}
                disabled={starBusy}
                onClick={() => void toggleStar()}
              >
                <IconStar filled={entry.starred} />
              </button>
              <button
                type="button"
                className="mcb-iconbtn"
                aria-label="复制原文链接"
                title="复制原文链接"
                onClick={() => {
                  void copyText(entry.url).then((ok) => {
                    props.notify(ok ? 'ok' : 'error', ok ? '已复制原文链接' : '复制原文链接失败')
                  })
                }}
              >
                <IconCopy size={16} />
              </button>
              <MenuTrigger
                label={<IconMore size={16} />}
                menuLabel="更多操作"
                ariaLabel="更多操作"
                className="mcb-iconbtn"
                items={moreItems}
              />
            </div>
          </React.Fragment>
        ) : (
          <h2 className="mcb-detail-title">{props.summaryTitle || '收藏详情'}</h2>
        )}
      </div>
      <div className="mcb-detail-body" ref={bodyRef}>
        {body}
      </div>

      {categoryOpen && entry ? (
        <CategoryChooserDialog
          entryId={entry.id}
          entryTitle={entryTitle(entry)}
          currentCategoryIds={entry.categoryIds}
          categories={categories}
          api={api}
          onClose={() => setCategoryOpen(false)}
          onChanged={async () => {
            await onChanged()
            reload()
          }}
        />
      ) : null}
      {deleteOpen && entry ? (
        <ConfirmDialog
          title="删除这条收藏？"
          confirmText="确认删除"
          danger
          busy={deleteBusy}
          error={deleteError}
          onCancel={() => {
            if (!deleteBusy) setDeleteOpen(false)
          }}
          onConfirm={() => void confirmDelete()}
        >
          <p className="mcb-modal-desc">
            将从本机删除这条收藏保存的文字稿、评论快照、分类记录与「我的笔记」，并移除它与分析对话的关联。
            DSH 中已有的分析会话会保留，也不会删除原视频。删除后无法恢复。
          </p>
          <p className="mcb-hint-text">条目：{entryTitle(entry)}</p>
        </ConfirmDialog>
      ) : null}
    </aside>
  )
}
