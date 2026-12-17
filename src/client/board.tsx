/**
 * Board page: top bar (search + task/settings/add actions), library tree
 * (全部收藏 / 未归类 / 渠道 → 博主 → 分类), content area (filters, sort, list or
 * cover wall, search results, four distinct empty states) and the reading panel.
 * Settings replaces the board content inside the same main panel.
 */
import React from 'react'
import type { ClientContext } from './contracts.js'
import type { CollectionApi } from './api.js'
import type {
  CollectionScope,
  ConfirmImportResponse,
  Creator,
  EntryFilters,
  EntrySummary,
  LibrarySnapshot,
  SearchMatch,
  SearchResponse,
  SortKey,
  Category,
  Tag,
} from '../types.js'
import { AddDialog } from './add-dialog.js'
import { boardServices, openNativeConversation } from './conversation.js'
import { DetailPanel } from './detail.js'
import { SettingsPage } from './settings.js'
import { TagCenterOverview } from './tag-center.js'
import { TasksDrawer } from './tasks.js'
import { consumeBoardIntent, subscribeBoardIntent, type BoardNavIntent } from './nav.js'
import {
  IconCardBookmark,
  IconChat,
  IconCheck,
  IconClose,
  IconCopy,
  IconFilter,
  IconFolder,
  IconGrid,
  IconInbox,
  IconList,
  IconMenu,
  IconNote,
  IconPlus,
  IconSearch,
  IconSettings,
  IconSidebar,
  IconStar,
  IconTag,
  IconTasks,
} from './icons.js'
import {
  applyFilters,
  attentionCount,
  classifyEmpty,
  copyText,
  countActiveFilters,
  creatorSort,
  entryTitle,
  errorMessage,
  filterChips,
  formatDate,
  formatDuration,
  hasActiveWork,
  inScope,
  isAbortError,
  matchFocusFrom,
  normalizeFilters,
  normalizeScope,
  platformLabel,
  removeFilterChip,
  sameScope,
  scopeCount,
  scopeLabel,
  scopePath,
  sortEntries,
  statusParts,
  statusFilterKind,
  categorySort,
  toSearchScope,
  type EmptyKind,
  type MatchFocus,
  type SettingsGroupId,
} from './logic.js'
import { MCB_CSS } from './styles.js'
import {
  Cover,
  EmptyState,
  HighlightedText,
  MenuHost,
  MenuTrigger,
  Modal,
  PromptDialog,
  SuggestionRow,
  CategoryChooserDialog,
  closeMenu as closeMenuSafely,
  type MenuItemDef,
} from './ui.js'

const SESSION_PREFIX = 'mcb.v1.'
const KEY = {
  collapsed: SESSION_PREFIX + 'collapsed',
  filters: SESSION_PREFIX + 'filters',
  scope: SESSION_PREFIX + 'scope',
  sort: SESSION_PREFIX + 'sort',
  view: SESSION_PREFIX + 'view',
  navCollapsed: SESSION_PREFIX + 'navCollapsed',
  sourceOpen: SESSION_PREFIX + 'sourceOpen',
}

function sessionStore(): Storage | null {
  try {
    return typeof sessionStorage !== 'undefined' ? sessionStorage : null
  } catch {
    return null
  }
}

function localStore(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    return null
  }
}

function readJson<T>(store: Storage | null, key: string): T | null {
  try {
    const raw = store?.getItem(key)
    if (!raw) return null
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

function writeJson(store: Storage | null, key: string, value: unknown): void {
  try {
    store?.setItem(key, JSON.stringify(value))
  } catch {
    // storage may be unavailable / full — view state is best effort
  }
}

function loadCollapsed(): Record<string, boolean> {
  const raw = readJson<unknown>(localStore(), KEY.collapsed)
  const out: Record<string, boolean> = {}
  if (Array.isArray(raw)) {
    for (const item of raw) if (typeof item === 'string') out[item] = true
  }
  return out
}

// ---------------------------------------------------------------------------
// Entry card (list row + cover-wall card)
// ---------------------------------------------------------------------------

interface EntryCardProps {
  entry: EntrySummary
  view: 'list' | 'wall'
  selected: boolean
  creatorName: string
  categoryNames: string[]
  tagById: Map<string, Tag>
  suggestBusy: boolean
  onOpen: (entryId: string) => void
  onToggleStar: (entry: EntrySummary) => void
  onAdopt: (entry: EntrySummary) => void
  onRegenerate: (entry: EntrySummary) => void
  onChangeCategory: (entry: EntrySummary) => void
  onOpenTag: (tagId: string) => void
}

function tagPrefix(origins: string[]): string {
  const caption = origins.includes('caption')
  const ai = origins.includes('ai')
  if (caption && ai) return '#✦'
  if (caption) return '#'
  if (ai) return '✦'
  return ''
}

function EntryCard(props: EntryCardProps): React.ReactElement {
  const { entry, view } = props
  const title = entryTitle(entry)
  const parts = statusParts(entry)
  const collected = formatDate(entry.collectedAt)
  const duration = typeof entry.durationSeconds === 'number' ? formatDuration(entry.durationSeconds) : ''
  const categoryLabel = entry.categoryIds.length > 0 ? (props.categoryNames.length > 0 ? props.categoryNames.join('、') : '未知分类') : '未归类'
  const open = (): void => props.onOpen(entry.id)
  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    if (event.target !== event.currentTarget) return
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      open()
    }
  }
  const starButton = (
    <button
      type="button"
      className="mcb-iconbtn mcb-star"
      data-on={entry.starred ? 'true' : undefined}
      aria-label={entry.starred ? '取消星标' : '加星标'}
      aria-pressed={entry.starred === true}
      title={entry.starred ? '取消星标' : '加星标'}
      onClick={(event) => {
        event.stopPropagation()
        props.onToggleStar(entry)
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <IconStar filled={entry.starred === true} size={15} />
    </button>
  )
  const noteFlag = entry.hasNote ? (
    <span className="mcb-noteflag" title="有笔记">
      <IconNote size={12} /> 笔记
    </span>
  ) : null
  const suggestion = (
    <SuggestionRow
      suggestion={entry.suggestion}
      busy={props.suggestBusy}
      onAdopt={() => props.onAdopt(entry)}
      onRegenerate={() => props.onRegenerate(entry)}
      onChangeCategory={() => props.onChangeCategory(entry)}
    />
  )
  const categoryButton = (
    <button
      type="button"
      className="mcb-catbtn"
      data-uncategorized={entry.categoryIds.length === 0 ? 'true' : undefined}
      aria-label={`更改分类（当前：${categoryLabel}）`}
      title="更改分类"
      onClick={(event) => {
        event.stopPropagation()
        props.onChangeCategory(entry)
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <span className="mcb-catlabel">{categoryLabel}</span> <span aria-hidden="true">⌄</span>
    </button>
  )
  const maxTags = view === 'wall' ? 2 : 3
  const resolvedTags = (entry.tags ?? []).flatMap((binding) => {
      const tag = props.tagById.get(binding.tagId)
      return tag === undefined ? [] : [{ tag, origins: binding.origins }]
    })
  const tagButtons = resolvedTags.slice(0, maxTags).map(({ tag, origins }) => (
    <button
      key={tag.id}
      type="button"
      className="mcb-tagchip"
      data-source={origins.includes('ai') && origins.includes('caption') ? 'both' : origins.includes('ai') ? 'ai' : 'caption'}
      aria-label={`${origins.includes('ai') ? 'AI 标签' : '话题标签'}：${tag.name}`}
      title={origins.includes('ai') ? 'AI 生成 / 整理的内容标签' : '来自原始文案的话题标签'}
      onClick={(event) => {
        event.stopPropagation()
        props.onOpenTag(tag.id)
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <span className="mcb-tagprefix" aria-hidden="true">{tagPrefix(origins)}</span>
      {tag.name}
    </button>
  ))
  const moreTags = resolvedTags.length > maxTags ? (
    <button
      type="button"
      className="mcb-tagmore"
      aria-label={`查看其余 ${resolvedTags.length - maxTags} 个标签`}
      onClick={(event) => {
        event.stopPropagation()
        props.onOpen(entry.id)
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      +{resolvedTags.length - maxTags}
    </button>
  ) : null
  const tagRow = resolvedTags.length > 0 ? (
    <div className="mcb-tagrow">
      {tagButtons}
      {moreTags}
    </div>
  ) : null

  if (view === 'wall') {
    return (
      <div
        className="mcb-wallcard"
        role="button"
        tabIndex={0}
        data-entry-id={entry.id}
        data-selected={props.selected ? 'true' : undefined}
        aria-label={`打开收藏：${title}`}
        aria-pressed={props.selected}
        onClick={open}
        onKeyDown={onKeyDown}
      >
        <Cover url={entry.coverUrl} size={26} duration={duration} />
        <span className="mcb-wallstar">{starButton}</span>
        <h3 className="mcb-cardtitle">{title}</h3>
        <div className="mcb-cardmeta">
          <span>{props.creatorName}</span>
          <span className="mcb-dot">·</span>
          <span>{collected || '日期未知'}</span>
        </div>
        <div className="mcb-cardbottom">
          <div className="mcb-cardterms">
            {categoryButton}
            {tagRow}
          </div>
          <div className="mcb-cardstatus">
            {parts.map((part) => (
              <span key={part.key} className="mcb-chip" data-tone={part.tone}>
                {part.label}
              </span>
            ))}
          </div>
        </div>
        {suggestion}
        {noteFlag ? <div className="mcb-wallfoot">{noteFlag}</div> : null}
      </div>
    )
  }

  return (
    <div
      className="mcb-card"
      role="button"
      tabIndex={0}
      data-entry-id={entry.id}
      data-selected={props.selected ? 'true' : undefined}
      aria-label={`打开收藏：${title}`}
      aria-pressed={props.selected}
      onClick={open}
      onKeyDown={onKeyDown}
    >
      <Cover url={entry.coverUrl} duration={duration} />
      <div className="mcb-cardmain">
        <div className="mcb-cardtitle-row">
          <h3 className="mcb-cardtitle">{title}</h3>
          <div className="mcb-cardaside">
            {starButton}
            {noteFlag}
          </div>
        </div>
        <div className="mcb-cardmeta">
          <span>{props.creatorName}</span>
          <span className="mcb-dot">·</span>
          <span>{platformLabel(entry.platform)}</span>
          <span className="mcb-dot">·</span>
          <span>{collected || '日期未知'}</span>
        </div>
        <div className="mcb-cardbottom">
          <div className="mcb-cardterms">
            {categoryButton}
            {tagRow}
          </div>
          <div className="mcb-cardstatus">
            {parts.map((part) => (
              <span key={part.key} className="mcb-chip" data-tone={part.tone}>
                {part.label}
              </span>
            ))}
          </div>
        </div>
        {suggestion}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Delete-category dialog
// ---------------------------------------------------------------------------

function DeleteCategoryDialog(props: {
  category: Category
  count: number
  siblings: Category[]
  onCancel: () => void
  onConfirm: (moveTo: { kind: 'category'; categoryId: string } | { kind: 'uncategorized' } | undefined) => Promise<void>
}): React.ReactElement {
  const candidates = props.siblings.filter((category) => category.id !== props.category.id)
  const [choice, setChoice] = React.useState<'move' | 'uncategorized' | null>(null)
  const [target, setTarget] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')
  const mountedRef = React.useRef(true)
  React.useEffect(() => {
    return () => {
      mountedRef.current = false
    }
  }, [])
  const moveTo = choice === 'move' ? (target !== '' ? { kind: 'category' as const, categoryId: target } : null) : choice === 'uncategorized' ? { kind: 'uncategorized' as const } : null
  const confirm = async (): Promise<void> => {
    if (busy) return
    if (props.count > 0 && !moveTo) return
    setBusy(true)
    setError('')
    try {
      await props.onConfirm(props.count > 0 ? (moveTo ?? undefined) : undefined)
    } catch (err) {
      if (mountedRef.current) {
        setError(errorMessage(err))
        setBusy(false)
      }
    }
  }
  return (
    <Modal
      title={`删除分类「${props.category.name}」？`}
      onClose={props.onCancel}
      dismissable={!busy}
      size="sm"
      footer={
        <>
          <button type="button" className="mcb-btn mcb-btn-ghost" onClick={props.onCancel} disabled={busy} data-autofocus>
            取消
          </button>
          <button type="button" className="mcb-btn mcb-btn-danger" onClick={() => void confirm()} disabled={busy || (props.count > 0 && !moveTo)}>
            {busy ? '处理中…' : '删除分类'}
          </button>
        </>
      }
    >
      {props.count === 0 ? (
        <p className="mcb-modal-desc">这是一个空分类。删除分类不会删除任何收藏，确认后会直接删除。</p>
      ) : (
        <p className="mcb-modal-desc">
          这个分类出现在 {props.count} 条收藏中。删除分类不会删除这些收藏；请选择是同时把它们移到另一个分类，还是仅移除这个分类（其它分类保留，没有其它分类的条目会进入未归类）：
        </p>
      )}
      {props.count > 0 ? (
      <div className="mcb-options" role="radiogroup" aria-label="删除分类后收藏的去处">
        <button
          type="button"
          role="radio"
          aria-checked={choice === 'move'}
          className="mcb-option"
          data-selected={choice === 'move' ? 'true' : undefined}
          disabled={candidates.length === 0 || busy}
          onClick={() => {
            setChoice('move')
            setError('')
          }}
        >
          <span aria-hidden="true">{choice === 'move' ? '●' : '○'}</span>
          <span className="mcb-option-name">同时移到另一个分类</span>
          {candidates.length === 0 ? <span className="mcb-option-tag">没有其他分类</span> : null}
        </button>
        {choice === 'move' && candidates.length > 0 ? (
          <select
            className="mcb-select"
            aria-label="目标分类"
            value={target}
            onChange={(event) => setTarget(event.target.value)}
            disabled={busy}
          >
            <option value="">选择目标分类…</option>
            {candidates.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        ) : null}
        <button
          type="button"
          role="radio"
          aria-checked={choice === 'uncategorized'}
          className="mcb-option"
          data-selected={choice === 'uncategorized' ? 'true' : undefined}
          disabled={busy}
          onClick={() => {
            setChoice('uncategorized')
            setError('')
          }}
        >
          <span aria-hidden="true">{choice === 'uncategorized' ? '●' : '○'}</span>
          <span className="mcb-option-name">仅移除这个分类</span>
        </button>
      </div>
      ) : null}
      {error ? (
        <p className="mcb-error-text" role="alert">
          {error}
        </p>
      ) : null}
    </Modal>
  )
}

// ---------------------------------------------------------------------------
// Board page
// ---------------------------------------------------------------------------

type BoardDialog =
  | { kind: 'newCategory' }
  | { kind: 'renameCategory'; categoryId: string; currentName: string }
  | { kind: 'deleteCategory'; category: Category }
  | {
      kind: 'changeCategory'
      entryId: string
      title: string
      currentCategoryIds: string[]
    }
  | null

interface NoticeState {
  id: number
  kind: 'ok' | 'error' | 'info' | 'warn'
  text: string
}

export interface BoardPageProps {
  api: CollectionApi
  ctx: ClientContext
}

export function BoardPage(props: BoardPageProps): React.ReactElement {
  const { api, ctx } = props

  // ---- server snapshot ----
  const [snapshot, setSnapshot] = React.useState<LibrarySnapshot | null>(null)
  const [loadError, setLoadError] = React.useState('')
  const snapshotRef = React.useRef<LibrarySnapshot | null>(null)
  snapshotRef.current = snapshot
  const inflightRef = React.useRef(false)
  const pendingRefreshRef = React.useRef(false)
  const mountedRef = React.useRef(true)
  React.useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const refreshRef = React.useRef<() => Promise<void>>(async () => {})
  const refresh = React.useCallback(async (): Promise<void> => {
    if (inflightRef.current) {
      pendingRefreshRef.current = true
      return
    }
    inflightRef.current = true
    try {
      const next = await api.snapshot()
      if (!mountedRef.current) return
      snapshotRef.current = next
      setSnapshot(next)
      setLoadError('')
    } catch (err) {
      if (!mountedRef.current) return
      if (isAbortError(err)) return
      setLoadError(errorMessage(err))
    } finally {
      inflightRef.current = false
      if (pendingRefreshRef.current && mountedRef.current) {
        pendingRefreshRef.current = false
        void refreshRef.current()
      }
    }
  }, [api])
  refreshRef.current = refresh

  React.useEffect(() => {
    void refresh()
  }, [refresh])

  const activeWork = hasActiveWork(snapshot)
  React.useEffect(() => {
    const timer = setInterval(
      () => {
        try {
          if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
        } catch {
          // ignore
        }
        void refreshRef.current()
      },
      activeWork ? 2000 : 10000,
    )
    return () => clearInterval(timer)
  }, [activeWork])

  React.useEffect(() => {
    const onFocus = (): void => {
      void refreshRef.current()
    }
    const onVisibility = (): void => {
      try {
        if (typeof document !== 'undefined' && document.visibilityState === 'visible') void refreshRef.current()
      } catch {
        // ignore
      }
    }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  // ---- persisted view state ----
  const [scope, setScope] = React.useState<CollectionScope>(() => normalizeScope(readJson(sessionStore(), KEY.scope)))
  const [filters, setFilters] = React.useState<EntryFilters>(() => normalizeFilters(readJson(sessionStore(), KEY.filters)))
  const [sort, setSort] = React.useState<SortKey>(() => {
    const saved = readJson<string>(localStore(), KEY.sort)
    return saved === 'published-desc' || saved === 'published-asc' || saved === 'title-asc' || saved === 'collected-desc'
      ? saved
      : 'collected-desc'
  })
  const [view, setView] = React.useState<'list' | 'wall'>(() => (readJson<string>(localStore(), KEY.view) === 'wall' ? 'wall' : 'list'))
  const [collapsed, setCollapsed] = React.useState<Record<string, boolean>>(() => loadCollapsed())
  const [navCollapsed, setNavCollapsed] = React.useState<boolean>(() => readJson<boolean>(localStore(), KEY.navCollapsed) === true)
  const [sourceOpen, setSourceOpen] = React.useState<boolean>(() => readJson<boolean>(localStore(), KEY.sourceOpen) === true)
  const [tagCenterOpen, setTagCenterOpen] = React.useState(false)
  const [tagRange, setTagRange] = React.useState<CollectionScope>({ kind: 'all' })
  const [selectedTagIds, setSelectedTagIds] = React.useState<string[]>([])
  const [tagMatch, setTagMatch] = React.useState<'any' | 'all'>('any')

  React.useEffect(() => {
    writeJson(sessionStore(), KEY.scope, toSearchScope(scope))
  }, [scope])
  React.useEffect(() => {
    writeJson(sessionStore(), KEY.filters, filters)
  }, [filters])
  React.useEffect(() => {
    writeJson(localStore(), KEY.sort, sort)
  }, [sort])
  React.useEffect(() => {
    writeJson(localStore(), KEY.view, view)
  }, [view])
  React.useEffect(() => {
    writeJson(localStore(), KEY.navCollapsed, navCollapsed)
  }, [navCollapsed])
  React.useEffect(() => {
    writeJson(localStore(), KEY.sourceOpen, sourceOpen)
  }, [sourceOpen])
  React.useEffect(() => {
    writeJson(
      localStore(),
      KEY.collapsed,
      Object.keys(collapsed).filter((key) => collapsed[key] === true),
    )
  }, [collapsed])

  // ---- UI state ----
  const [searchInput, setSearchInput] = React.useState('')
  const [query, setQuery] = React.useState('')
  const [searchAll, setSearchAll] = React.useState(false)
  const [searchNonce, setSearchNonce] = React.useState(0)
  const [searchState, setSearchState] = React.useState<{ loading: boolean; result: SearchResponse | null; error: string }>({
    loading: false,
    result: null,
    error: '',
  })
  const searchRef = React.useRef<HTMLInputElement>(null)
  const [selectedId, setSelectedId] = React.useState<string | null>(null)
  const selectedIdRef = React.useRef<string | null>(null)
  selectedIdRef.current = selectedId
  const [focusHint, setFocusHint] = React.useState<MatchFocus | null>(null)
  const [expanded, setExpanded] = React.useState(false)
  const lastClosedRef = React.useRef<string | null>(null)
  const [settingsOpen, setSettingsOpen] = React.useState(false)
  const settingsOpenRef = React.useRef(false)
  settingsOpenRef.current = settingsOpen
  const [settingsGroup, setSettingsGroup] = React.useState<SettingsGroupId>('collection')
  const [addOpen, setAddOpen] = React.useState(false)
  const addOpenRef = React.useRef(false)
  addOpenRef.current = addOpen
  const [tasksOpen, setTasksOpen] = React.useState(false)
  const tasksOpenRef = React.useRef(false)
  tasksOpenRef.current = tasksOpen
  const [notice, setNotice] = React.useState<NoticeState | null>(null)
  const noticeSeqRef = React.useRef(0)
  const [treeOpen, setTreeOpen] = React.useState(false)
  const [filterPanel, setFilterPanel] = React.useState(false)
  const [askBusy, setAskBusy] = React.useState(false)
  const [cardDialog, setCardDialog] = React.useState<{ title: string; card: string; completeness: string } | null>(null)
  const [cardCopy, setCardCopy] = React.useState<'idle' | 'ok' | 'error'>('idle')
  const [dialog, setDialog] = React.useState<BoardDialog>(null)
  const [suggestBusyId, setSuggestBusyId] = React.useState<string | null>(null)
  const [helpOpen, setHelpOpen] = React.useState(false)
  const [migrationOpen, setMigrationOpen] = React.useState(false)

  const notify = React.useCallback((kind: NoticeState['kind'], text: string): void => {
    noticeSeqRef.current += 1
    setNotice({ id: noticeSeqRef.current, kind, text })
  }, [])

  // auto-dismiss non-error notices
  React.useEffect(() => {
    if (!notice || notice.kind === 'error') return
    const timer = setTimeout(() => {
      setNotice((current) => (current === notice ? null : current))
    }, 9000)
    return () => clearTimeout(timer)
  }, [notice])

  // ---- navigation intents from the conversation header entry ----
  React.useEffect(() => {
    const applyIntent = (intent: BoardNavIntent | null): void => {
      if (!intent || (!intent.entryId && !intent.scope)) return
      try {
        closeMenuSafely()
      } catch {
        // ignore
      }
      setSettingsOpen(false)
      setTasksOpen(false)
      setAddOpen(false)
      setFocusHint(null)
      setExpanded(false)
      if (intent.scope) {
        setScope(toSearchScope(intent.scope))
        setTagCenterOpen(false)
        setSelectedTagIds([])
        setTagMatch('any')
        setSearchAll(false)
        setTreeOpen(false)
        setSelectedId(intent.entryId ?? null)
      } else if (intent.entryId) {
        setSelectedId(intent.entryId)
      }
    }
    applyIntent(consumeBoardIntent())
    const unsubscribe = subscribeBoardIntent((intent) => applyIntent(intent))
    return unsubscribe
  }, [])

  // ---- global shortcuts ----
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        if (settingsOpenRef.current) {
          setSettingsOpen(false)
          setTimeout(() => {
            try {
              searchRef.current?.focus()
            } catch {
              // ignore
            }
          }, 0)
          return
        }
        if (addOpenRef.current || tasksOpenRef.current) return
        const el = searchRef.current
        if (el) {
          el.focus()
          try {
            el.select()
          } catch {
            // ignore
          }
        }
        return
      }
      if (event.key === 'Escape' && !event.defaultPrevented) {
        if (selectedIdRef.current) return // the detail panel handles its own Escape
        if (filterPanel) setFilterPanel(false)
        if (treeOpen) setTreeOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [filterPanel, treeOpen])

  // ---- return focus to the card after the detail closes ----
  React.useEffect(() => {
    if (selectedId !== null) return
    const closedId = lastClosedRef.current
    if (!closedId) return
    lastClosedRef.current = null
    const timer = setTimeout(() => {
      try {
        const el = document.querySelector('[data-entry-id="' + closedId + '"]') as HTMLElement | null
        if (el && typeof el.focus === 'function') el.focus()
      } catch {
        // ignore
      }
    }, 30)
    return () => clearTimeout(timer)
  }, [selectedId])

  // ---- search debounce ----
  React.useEffect(() => {
    const trimmed = searchInput.trim()
    if (trimmed === '') {
      setQuery('')
      return
    }
    const timer = setTimeout(() => setQuery(trimmed), 250)
    return () => clearTimeout(timer)
  }, [searchInput])

  // ---- derived tree data ----
  const creators = React.useMemo(() => (snapshot?.creators ?? []).slice().sort(creatorSort), [snapshot?.creators])
  const categories = React.useMemo(() => (snapshot?.categories ?? []).slice().sort(categorySort), [snapshot?.categories])
  const categoryById = React.useMemo(() => {
    const map = new Map<string, Category>()
    for (const category of categories) map.set(category.id, category)
    return map
  }, [categories])
  const creatorById = React.useMemo(() => {
    const map = new Map<string, Creator>()
    for (const creator of creators) map.set(creator.id, creator)
    return map
  }, [creators])
  const tags = React.useMemo(
    () => (snapshot?.tags ?? []).slice().sort((a, b) => a.name.localeCompare(b.name, 'zh')),
    [snapshot?.tags],
  )
  const tagById = React.useMemo(() => {
    const map = new Map<string, Tag>()
    for (const tag of snapshot?.tags ?? []) map.set(tag.id, tag)
    return map
  }, [snapshot?.tags])
  const entryById = React.useMemo(() => {
    const map = new Map<string, EntrySummary>()
    for (const entry of snapshot?.entries ?? []) map.set(entry.id, entry)
    return map
  }, [snapshot?.entries])

  const channels = React.useMemo(() => {
    const map = new Map<string, Creator[]>()
    for (const creator of creators) {
      const list = map.get(creator.platform)
      if (list) list.push(creator)
      else map.set(creator.platform, [creator])
    }
    for (const platform of Object.keys(snapshot?.counts?.byChannel ?? {})) {
      if (!map.has(platform)) map.set(platform, [])
    }
    const out: { platform: string; creators: Creator[]; count: number }[] = []
    for (const [platform, list] of map) {
      const visible = list.filter((creator) => (snapshot?.counts?.byCreator?.[creator.id] ?? 0) > 0)
      const count = snapshot?.counts?.byChannel?.[platform] ?? 0
      if (count > 0 || visible.length > 0) out.push({ platform, creators: visible, count })
    }
    return out
  }, [creators, snapshot?.counts])

  // ---- derived view data ----
  const allEntries = React.useMemo(() => snapshot?.entries ?? [], [snapshot])
  const tagFilterScope = React.useMemo<CollectionScope>(
    () => ({ kind: 'tag', tagIds: selectedTagIds, tagMatch, range: tagRange }),
    [selectedTagIds, tagMatch, tagRange],
  )
  const tagBaseEntries = React.useMemo(() => allEntries.filter((entry) => inScope(entry, tagRange)), [allEntries, tagRange])
  const scoped = React.useMemo(
    () => allEntries.filter((entry) => inScope(entry, tagCenterOpen ? tagFilterScope : scope)),
    [allEntries, scope, tagCenterOpen, tagFilterScope],
  )
  const filterCount = countActiveFilters(filters)
  const filtersKey = JSON.stringify(filters)
  const filtered = React.useMemo(
    () => sortEntries(applyFilters(scoped, filters), sort),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scoped, filtersKey, sort],
  )
  const chips = filterChips(filters)
  const scopeForSearch = React.useMemo(
    () => (tagCenterOpen ? tagFilterScope : toSearchScope(scope)),
    [tagCenterOpen, tagFilterScope, scope],
  )
  const effectiveAll = !tagCenterOpen && (searchAll || scope.kind === 'all')
  const pathSegments = React.useMemo(
    () => scopePath(scope, creators, categories, tags),
    [scope, creators, categories, tags],
  )
  const nodeName = pathSegments.length > 0 ? pathSegments[pathSegments.length - 1] : '全部收藏'
  const searchScopeName = React.useMemo(() => {
    if (!tagCenterOpen) return nodeName
    const names = selectedTagIds
      .map((id) => tagById.get(id)?.name)
      .filter((name): name is string => name !== undefined)
    const rangeName = scopeLabel(tagRange, creators, categories, tags)
    return names.length > 0 ? `${rangeName} · 标签：${names.join('、')}` : rangeName
  }, [tagCenterOpen, selectedTagIds, tagById, nodeName, tagRange, creators, categories, tags])

  // ---- search ----
  React.useEffect(() => {
    if (query === '') {
      setSearchState({ loading: false, result: null, error: '' })
      return
    }
    const controller = new AbortController()
    setSearchState((prev) => ({ loading: true, result: prev.result, error: '' }))
    const request =
      filterCount > 0
        ? { query, scope: effectiveAll ? ({ kind: 'all' } as CollectionScope) : scopeForSearch, filters }
        : { query, scope: effectiveAll ? ({ kind: 'all' } as CollectionScope) : scopeForSearch }
    api
      .search(request, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return
        setSearchState({ loading: false, result: res, error: '' })
      })
      .catch((err) => {
        if (controller.signal.aborted || isAbortError(err)) return
        setSearchState({ loading: false, result: null, error: errorMessage(err) })
      })
    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, query, effectiveAll, scopeForSearch, filtersKey, snapshot?.revision, searchNonce])

  // ---- entry helpers ----
  const openEntry = React.useCallback((entryId: string, hint?: MatchFocus | null): void => {
    setSelectedId(entryId)
    setFocusHint(hint ?? null)
    setExpanded(false)
  }, [])

  const closeDetail = React.useCallback((): void => {
    lastClosedRef.current = selectedIdRef.current
    setSelectedId(null)
    setFocusHint(null)
    setExpanded(false)
  }, [])

  const openSettings = (group: SettingsGroupId = 'collection'): void => {
    setSettingsGroup(group)
    setSettingsOpen(true)
    setTasksOpen(false)
    setAddOpen(false)
  }

  // ---- mutations ----
  const toggleStar = async (entry: EntrySummary): Promise<void> => {
    try {
      await api.updateEntry({ id: entry.id, patch: { starred: !entry.starred } })
      await refresh()
    } catch (err) {
      notify('error', errorMessage(err))
    }
  }

  const adoptSuggestion = async (entry: EntrySummary): Promise<void> => {
    const suggestion = entry.suggestion
    if (!suggestion || suggestBusyId) return
    setSuggestBusyId(entry.id)
    try {
      await api.adoptSuggestion(suggestion.id)
      await refresh()
      notify('ok', '已采用分类建议')
    } catch (err) {
      notify('error', errorMessage(err))
    } finally {
      setSuggestBusyId(null)
    }
  }

  const regenerateSuggestion = async (entry: EntrySummary): Promise<void> => {
    if (suggestBusyId) return
    setSuggestBusyId(entry.id)
    try {
      await api.regenerateSuggestion(entry.suggestion?.id ?? entry.id)
      await refresh()
      notify('info', '已开始重新自动归类')
    } catch (err) {
      notify('error', errorMessage(err))
    } finally {
      setSuggestBusyId(null)
    }
  }

  const openChangeCategory = (entry: EntrySummary): void => {
    setDialog({
      kind: 'changeCategory',
      entryId: entry.id,
      title: entryTitle(entry),
      currentCategoryIds: [...entry.categoryIds],
    })
  }

  const moveCreator = async (creator: Creator, direction: -1 | 1): Promise<void> => {
    const siblings = creators.filter((item) => item.platform === creator.platform)
    const index = siblings.findIndex((item) => item.id === creator.id)
    const target = index + direction
    if (index < 0 || target < 0 || target >= siblings.length) return
    const ordered = siblings.slice()
    const tmp = ordered[index]
    ordered[index] = ordered[target]
    ordered[target] = tmp
    try {
      await api.reorderCreators({ platform: creator.platform, orderedIds: ordered.map((item) => item.id) })
      await refresh()
    } catch (err) {
      notify('error', errorMessage(err))
    }
  }

  const moveCategory = async (category: Category, direction: -1 | 1): Promise<void> => {
    const siblings = categories.slice().sort(categorySort)
    const index = siblings.findIndex((item) => item.id === category.id)
    const target = index + direction
    if (index < 0 || target < 0 || target >= siblings.length) return
    const ordered = siblings.slice()
    const tmp = ordered[index]
    ordered[index] = ordered[target]
    ordered[target] = tmp
    try {
      await api.reorderCategories({ orderedIds: ordered.map((item) => item.id) })
      await refresh()
    } catch (err) {
      notify('error', errorMessage(err))
    }
  }

  const creatorMenu = (creator: Creator): MenuItemDef[] => {
    const siblings = creators.filter((item) => item.platform === creator.platform)
    const index = siblings.findIndex((item) => item.id === creator.id)
    return [
      { key: 'up', label: '上移', disabled: index <= 0, onSelect: () => void moveCreator(creator, -1) },
      {
        key: 'down',
        label: '下移',
        disabled: index < 0 || index >= siblings.length - 1,
        onSelect: () => void moveCreator(creator, 1),
      },
    ]
  }

  const categoryMenu = (category: Category): MenuItemDef[] => {
    const siblings = categories.slice().sort(categorySort)
    const index = siblings.findIndex((item) => item.id === category.id)
    return [
      { key: 'rename', label: '重命名…', onSelect: () => setDialog({ kind: 'renameCategory', categoryId: category.id, currentName: category.name }) },
      { key: 'up', label: '上移', disabled: index <= 0, onSelect: () => void moveCategory(category, -1) },
      { key: 'down', label: '下移', disabled: index < 0 || index >= siblings.length - 1, onSelect: () => void moveCategory(category, 1) },
      {
        key: 'delete',
        label: '删除分类…',
        danger: true,
        separatorBefore: true,
        onSelect: () => setDialog({ kind: 'deleteCategory', category }),
      },
    ]
  }

  const handleImported = async (result: ConfirmImportResponse): Promise<void> => {
    setAddOpen(false)
    const created = result?.createdIds?.length ?? 0
    const existing = result?.existingIds?.length ?? 0
    if (created > 0) {
      notify('ok', `已收藏，正在生成文字稿与评论${existing > 0 ? `（另有 ${existing} 条已收藏过）` : ''}`)
    } else if (existing > 0) {
      notify('info', `这些内容已经在收藏中（${existing} 条），没有重复收藏`)
    } else {
      notify('ok', '已收藏')
    }
    await refresh()
  }

  const askCollection = async (): Promise<void> => {
    if (askBusy) return
    setAskBusy(true)
    setCardDialog(null)
    setCardCopy('idle')
    const requestScope = tagCenterOpen ? tagFilterScope : toSearchScope(scope)
    const services = boardServices(ctx)
    if (!services.sessions) {
      try {
        const res = await api.conversationContext({ scope: requestScope })
        setCardDialog({
          title: res?.title || '收藏分析',
          card: res?.card || '',
          completeness: res?.completeness || '',
        })
      } catch (err) {
        notify('error', errorMessage(err))
      }
      setAskBusy(false)
      return
    }
    try {
      const res = await openNativeConversation({
        api,
        sessions: services.sessions,
        uiWorkspace: services.uiWorkspace,
        context: { scope: requestScope },
        scope: { kind: 'collection', scope: requestScope },
        mode: 'range',
      })
      setAskBusy(false)
      await refresh()
      if (!res.opened) {
        notify(
          'info',
          `${res.notice ? `${res.notice} ` : ''}已创建并关联 DSH 对话「${res.title}」，但当前界面无法自动打开，请在 DSH 对话列表中找到它（会话 ${res.sessionId}）。`,
        )
      } else if (res.notice) {
        notify('info', res.notice)
      }
    } catch (err) {
      setAskBusy(false)
      notify('error', errorMessage(err))
    }
  }

  const copyCardDialog = async (): Promise<void> => {
    if (!cardDialog) return
    const text = [cardDialog.title, cardDialog.completeness, cardDialog.card].filter((part) => part && part.trim() !== '').join('\n\n')
    const ok = await copyText(text)
    setCardCopy(ok ? 'ok' : 'error')
  }

  const selectScope = (next: CollectionScope): void => {
    setScope(toSearchScope(next))
    setTagCenterOpen(false)
    setSelectedTagIds([])
    setTagMatch('any')
    setSearchAll(false)
    setTreeOpen(false)
  }

  const enterTagCenterFromNav = (): void => {
    setTagCenterOpen(true)
    setTagRange({ kind: 'all' })
    setSelectedTagIds([])
    setTagMatch('any')
    setSearchAll(false)
    setTreeOpen(false)
  }

  const exitTagCenter = (): void => {
    setTagCenterOpen(false)
    setSelectedTagIds([])
    setTagMatch('any')
  }

  const toggleSelectedTag = (tagId: string): void => {
    setSelectedTagIds((prev) => (prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId]))
  }

  const openTagFromCard = (tagId: string): void => {
    if (tagCenterOpen) {
      toggleSelectedTag(tagId)
      return
    }
    setTagRange(toSearchScope(scope))
    setSelectedTagIds([tagId])
    setTagMatch('any')
    setTagCenterOpen(true)
    setSearchAll(false)
  }

  const clearFilters = (): void => {
    setFilters({})
    setFilterPanel(false)
  }

  const clearSearch = (): void => {
    setSearchInput('')
    setQuery('')
    setSearchAll(false)
  }

  const dismissMigrationNotice = async (): Promise<void> => {
    try {
      await api.dismissMigration(true)
      await refresh()
    } catch (err) {
      notify('error', errorMessage(err))
    }
  }

  const mergeMigrationGroup = async (members: Array<{ categoryId: string; name: string }>, baseName: string): Promise<void> => {
    if (members.length < 2) return
    const target = members[0] as { categoryId: string; name: string }
    try {
      for (const member of members.slice(1)) {
        await api.mergeCategories({ sourceId: member.categoryId, targetId: target.categoryId })
      }
      try {
        await api.renameCategory({ id: target.categoryId, name: baseName })
      } catch {
        // The merge itself succeeded; an unrelated category may already own
        // the base name, so the user can still rename the target manually.
      }
      await refresh()
      notify('ok', `已合并同名分类为「${baseName}」`)
    } catch (err) {
      notify('error', errorMessage(err))
      await refresh()
    }
  }

  // ---- empty state ----
  const emptyKind: EmptyKind | null = classifyEmpty({
    totalEntries: allEntries.length,
    scopedCount: scoped.length,
    visibleCount: filtered.length,
    query,
    filterCount,
  })

  const renderEmpty = (kind: EmptyKind): React.ReactElement => {
    if (tagCenterOpen && kind !== 'library') {
      if (tagBaseEntries.length === 0) {
        return (
          <EmptyState
            title="这个范围没有收藏"
            desc="当前统计范围内还没有内容，切换范围或添加收藏后再查看标签。"
            action={
              <button type="button" className="mcb-btn mcb-btn-ghost" onClick={() => setTagRange({ kind: 'all' })}>
                查看全部收藏
              </button>
            }
          />
        )
      }
      if (scoped.length === 0 && selectedTagIds.length > 0) {
        const names = selectedTagIds.map((id) => tagById.get(id)?.name).filter((name): name is string => name !== undefined)
        return (
          <EmptyState
            title="没有符合所选标签的内容"
            desc={`当前范围内没有${tagMatch === 'all' ? '同时包含' : '包含任一'}「${names.join('」「')}」的收藏。`}
            action={
              <button
                type="button"
                className="mcb-btn mcb-btn-primary"
                onClick={() => {
                  setSelectedTagIds([])
                  setTagMatch('any')
                }}
              >
                清除标签条件
              </button>
            }
          />
        )
      }
    }
    if (kind === 'library') {
      return (
        <EmptyState
          title="把收藏变成能读、能搜、能用的资料库"
          desc="粘贴一条抖音分享链接：收藏看板会保存链接、生成文字稿并自动归类，还能搜索、记笔记、手动调整分类、整理标签，或让 DSH 用它分析。"
          action={
            <>
              <button type="button" className="mcb-btn mcb-btn-primary" onClick={() => setAddOpen(true)}>
                <IconPlus size={14} /> 添加第一条收藏
              </button>
              <button type="button" className="mcb-btn mcb-btn-ghost" onClick={() => setHelpOpen(true)}>
                了解支持的链接
              </button>
            </>
          }
        />
      )
    }
    if (kind === 'category') {
      const desc =
        scope.kind === 'uncategorized'
          ? '没有未归类的收藏——每条收藏都已经有了分类。'
          : scope.kind === 'category'
            ? '这个分类下还没有收藏。可以在卡片或详情里用「更改分类」把收藏移进来。'
            : scope.kind === 'creator'
              ? '这位博主还没有收藏，或者内容都在其他分类里。'
              : '这个分类下还没有收藏。'
      return (
        <EmptyState
          title="这个范围没有内容"
          desc={desc}
          action={
            <>
              <button type="button" className="mcb-btn mcb-btn-primary" onClick={() => setAddOpen(true)}>
                添加内容
              </button>
              {!sameScope(scope, { kind: 'all' }) ? (
                <button type="button" className="mcb-btn mcb-btn-ghost" onClick={() => selectScope({ kind: 'all' })}>
                  查看全部收藏
                </button>
              ) : null}
            </>
          }
        />
      )
    }
    if (kind === 'filtered') {
      return (
        <EmptyState
          title="没有符合筛选条件的内容"
          desc={`当前有 ${filterCount} 个筛选条件，这个范围里没有同时满足它们的收藏（范围内共 ${scoped.length} 条）。筛选在切换范围时会保留。`}
          action={
            <>
              <button type="button" className="mcb-btn mcb-btn-primary" onClick={clearFilters}>
                清除筛选
              </button>
            </>
          }
        />
      )
    }
    return <EmptyState title="没有找到这个词" desc="换个关键词，或调整搜索范围再试试。" action={null} />
  }

  // ---- search results ----
  const renderSearch = (): React.ReactElement => {
    const scopeText = effectiveAll ? '全部收藏' : `「${searchScopeName}」`
    if (searchState.error) {
      return (
        <div className="mcb-callout" data-tone="error">
          <span className="mcb-callout-title">搜索失败</span>
          <p className="mcb-error-text" role="alert">
            {searchState.error}
          </p>
          <div className="mcb-callout-actions">
            <button type="button" className="mcb-btn mcb-btn-sm" onClick={() => setSearchNonce((n) => n + 1)}>
              重试
            </button>
            {!tagCenterOpen && scope.kind !== 'all' && !effectiveAll ? (
              <button type="button" className="mcb-btn mcb-btn-sm" onClick={() => setSearchAll(true)}>
                搜索全部收藏
              </button>
            ) : null}
          </div>
        </div>
      )
    }
    if (searchState.result === null) {
      return <div className="mcb-loading">正在搜索…</div>
    }
    const items = searchState.result.items ?? []
    if (items.length === 0) {
      return (
        <EmptyState
          title={`没有找到「${query}」`}
          desc={`已在${scopeText}中搜索标题、博主、分类、标签、文字稿、笔记与已采集的热门评论。${filterCount > 0 ? `当前还启用了 ${filterCount} 个筛选条件，可能排除了部分结果。` : ''}`}
          action={
            <>
              <button type="button" className="mcb-btn mcb-btn-primary" onClick={clearSearch}>
                清除搜索
              </button>
              {!tagCenterOpen && scope.kind !== 'all' && !effectiveAll ? (
                <button type="button" className="mcb-btn" onClick={() => setSearchAll(true)}>
                  搜索全部收藏
                </button>
              ) : null}
              {filterCount > 0 ? (
                <button type="button" className="mcb-btn mcb-btn-ghost" onClick={clearFilters}>
                  清除筛选
                </button>
              ) : null}
            </>
          }
        />
      )
    }
    return (
      <React.Fragment>
        <div className="mcb-searchhead">
          <span>
            在{scopeText}中找到 <strong>{searchState.result.total ?? items.length}</strong> 条结果
            {searchState.loading ? '（更新中…）' : ''}
            {filterCount > 0 ? ` · 已应用 ${filterCount} 个筛选条件` : ''}
          </span>
          <button type="button" className="mcb-btn mcb-btn-ghost mcb-btn-sm" onClick={clearSearch}>
            清除搜索
          </button>
        </div>
        <ul className="mcb-results">
          {items.map((item) => {
            const summary = entryById.get(item.entryId)
            const matches: SearchMatch[] = item.matches ?? []
            const first = matches[0]
            const hint = first ? matchFocusFrom(query, first) : null
            const path =
              item.path && item.path.length > 0
                ? item.path.join(' › ')
                : summary
                  ? [
                      platformLabel(summary.platform),
                      creatorById.get(summary.creatorId ?? '')?.name ?? summary.authorName ?? '未知博主',
                      summary.categoryIds.length > 0
                        ? summary.categoryIds.map((id) => categoryById.get(id)?.name ?? '未知分类').join('、')
                        : '未归类',
                    ].join(' › ')
                  : ''
            return (
              <li key={item.entryId}>
                <div
                  className="mcb-result"
                  role="button"
                  tabIndex={0}
                  data-entry-id={item.entryId}
                  data-selected={selectedId === item.entryId ? 'true' : undefined}
                  aria-label={`打开搜索结果：${item.title || '待识别视频'}`}
                  onClick={() => openEntry(item.entryId, hint)}
                  onKeyDown={(event) => {
                    if (event.target !== event.currentTarget) return
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      openEntry(item.entryId, hint)
                    }
                  }}
                >
                  {summary ? (
                    <Cover
                      url={summary.coverUrl}
                      duration={typeof summary.durationSeconds === 'number' ? formatDuration(summary.durationSeconds) : undefined}
                    />
                  ) : null}
                  <div className="mcb-result-main">
                    <h3 className="mcb-result-title">
                      <HighlightedText text={item.title || '待识别视频'} query={query} />
                    </h3>
                    {path ? <div className="mcb-result-path">{path}</div> : null}
                    {matches.slice(0, 5).map((match, index) => (
                      <div className="mcb-match" key={index}>
                        <span className="mcb-match-field">{matchFieldLabel(match.field)}</span>
                        <span className="mcb-match-snippet">
                          <HighlightedText text={match.snippet || ''} query={query} />
                        </span>
                      </div>
                    ))}
                    {matches.length > 5 ? <div className="mcb-hint-text">还有 {matches.length - 5} 处命中…</div> : null}
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      </React.Fragment>
    )
  }

  const matchFieldLabel = (field: SearchMatch['field']): string => {
    switch (field) {
      case 'title':
        return '标题'
      case 'summary':
        return '摘要'
      case 'creator':
        return '博主'
      case 'category':
        return '分类'
      case 'tag':
        return '标签'
      case 'transcript':
        return '文字稿'
      case 'note':
        return '笔记'
      case 'comments':
        return '评论'
      default:
        return String(field)
    }
  }

  // ---- filter panel ----
  const patchFilters = (patch: Partial<EntryFilters>): void => {
    setFilters((prev) => {
      const next: EntryFilters = { ...prev, ...patch }
      for (const key of Object.keys(next) as (keyof EntryFilters)[]) {
        const value = next[key]
        if (value === undefined || value === '') delete next[key]
      }
      return next
    })
  }

  const renderFilterPanel = (): React.ReactElement => (
    <div className="mcb-filterpanel" role="group" aria-label="筛选条件">
      <div className="mcb-field">
        <span className="mcb-field-label">状态</span>
        <div className="mcb-seg" role="group" aria-label="按状态筛选">
          {(['ready', 'processing', 'incomplete'] as const).map((status) => (
            <button
              key={status}
              type="button"
              data-on={filters.status === status ? 'true' : 'false'}
              aria-pressed={filters.status === status}
              onClick={() => patchFilters({ status: filters.status === status ? undefined : status })}
            >
              {status === 'ready' ? '已就绪' : status === 'processing' ? '处理中' : '有缺项'}
            </button>
          ))}
        </div>
      </div>
      <div className="mcb-field">
        <span className="mcb-field-label">其他</span>
        <div className="mcb-field-row">
          <label className="mcb-checklabel">
            <input
              type="checkbox"
              checked={filters.starred === true}
              onChange={(event) => patchFilters({ starred: event.target.checked ? true : undefined })}
            />
            星标
          </label>
          <label className="mcb-checklabel">
            <input
              type="checkbox"
              checked={filters.hasNote === true}
              onChange={(event) => patchFilters({ hasNote: event.target.checked ? true : undefined })}
            />
            有笔记
          </label>
        </div>
      </div>
      <div className="mcb-field">
        <span className="mcb-field-label">发布时间范围</span>
        <div className="mcb-field-row">
          <input
            type="date"
            className="mcb-input"
            aria-label="发布时间从"
            value={filters.publishedFrom ?? ''}
            onChange={(event) => patchFilters({ publishedFrom: event.target.value || undefined })}
          />
          <span className="mcb-hint-text">至</span>
          <input
            type="date"
            className="mcb-input"
            aria-label="发布时间到"
            value={filters.publishedTo ?? ''}
            onChange={(event) => patchFilters({ publishedTo: event.target.value || undefined })}
          />
        </div>
      </div>
      <div className="mcb-field">
        <span className="mcb-field-label">收藏时间范围</span>
        <div className="mcb-field-row">
          <input
            type="date"
            className="mcb-input"
            aria-label="收藏时间从"
            value={filters.collectedFrom ?? ''}
            onChange={(event) => patchFilters({ collectedFrom: event.target.value || undefined })}
          />
          <span className="mcb-hint-text">至</span>
          <input
            type="date"
            className="mcb-input"
            aria-label="收藏时间到"
            value={filters.collectedTo ?? ''}
            onChange={(event) => patchFilters({ collectedTo: event.target.value || undefined })}
          />
        </div>
      </div>
      <div className="mcb-filteractions">
        <span className="mcb-hint-text">没有发布时间的条目不会出现在发布时间筛选里；筛选在切换分类时会保留。</span>
        <span className="mcb-actions">
          <button type="button" className="mcb-btn mcb-btn-ghost mcb-btn-sm" onClick={clearFilters} disabled={filterCount === 0}>
            清除全部
          </button>
          <button type="button" className="mcb-btn mcb-btn-sm" onClick={() => setFilterPanel(false)}>
            完成
          </button>
        </span>
      </div>
    </div>
  )

  // ---- top bar & early states ----
  const pageStyle = <style>{MCB_CSS}</style>

  if (!snapshot) {
    return (
      <div className="mcb-page" data-view="board">
        {pageStyle}
        {loadError ? (
          <div className="mcb-empty" role="alert">
            <p className="mcb-empty-title">没能打开收藏看板</p>
            <p className="mcb-empty-desc">{loadError}</p>
            <div className="mcb-empty-actions">
              <button type="button" className="mcb-btn mcb-btn-primary" onClick={() => void refresh()}>
                重试
              </button>
            </div>
          </div>
        ) : (
          <div className="mcb-loading" role="status">
            正在打开收藏看板…
          </div>
        )}
      </div>
    )
  }

  const taskCount = attentionCount(snapshot)
  const headerCount = filterCount > 0 ? filtered.length : tagCenterOpen ? scoped.length : scopeCount(scope, snapshot.counts) || scoped.length
  const tagRangeOptions: Array<{ key: string; label: string; scope: CollectionScope }> = [
    { key: 'all', label: '全部收藏', scope: { kind: 'all' } },
    { key: 'uncategorized', label: '未归类', scope: { kind: 'uncategorized' } },
    ...categories.map((category) => ({
      key: 'category:' + category.id,
      label: category.name,
      scope: { kind: 'category', categoryId: category.id } as CollectionScope,
    })),
  ]
  for (const channel of channels) {
    tagRangeOptions.push({ key: 'channel:' + channel.platform, label: platformLabel(channel.platform), scope: { kind: 'channel', platform: channel.platform } })
    for (const creator of channel.creators) {
      tagRangeOptions.push({ key: 'creator:' + creator.id, label: `${platformLabel(creator.platform)} › ${creator.name}`, scope: { kind: 'creator', creatorId: creator.id } })
    }
  }
  const normalizedTagRange = toSearchScope(tagRange)
  const tagRangeKey = tagRangeOptions.find((option) => sameScope(option.scope, normalizedTagRange))?.key ?? 'all'

  if (settingsOpen) {
    return (
      <div className="mcb-page" data-view="settings">
        {pageStyle}
        <SettingsPage
          api={api}
          snapshot={snapshot}
          initialGroup={settingsGroup}
          onBack={() => setSettingsOpen(false)}
          onChanged={refresh}
          pickDirectory={(() => {
            const ui = boardServices(ctx).uiWorkspace
            if (!ui || typeof ui.pickDirectory !== 'function') return undefined
            return () => ui.pickDirectory!()
          })()}
          onAddContent={() => {
            setSettingsOpen(false)
            setAddOpen(true)
          }}
        />
        <MenuHost />
      </div>
    )
  }

  return (
    <div className="mcb-page" data-view="board">
      {pageStyle}
      <header className="mcb-topbar">
        <div className="mcb-brand">
          <button
            type="button"
            className="mcb-iconbtn mcb-tree-toggle"
            aria-label="打开目录"
            title="打开目录"
            onClick={() => setTreeOpen((value) => !value)}
          >
            <IconMenu />
          </button>
          {navCollapsed ? (
            <button
              type="button"
              className="mcb-btn mcb-btn-ghost mcb-btn-sm mcb-nav-toggle"
              aria-expanded={false}
              aria-controls="mcb-library-nav"
              aria-label="展开目录"
              title="展开目录"
              onClick={() => setNavCollapsed(false)}
            >
              <IconSidebar size={15} opened={false} />
              <span>展开目录</span>
            </button>
          ) : null}
          <span className="mcb-brandmark" aria-hidden="true">
            <IconCardBookmark size={19} />
          </span>
          <span className="mcb-brandtext">
            <h1 className="mcb-title">收藏看板</h1>
            <span className="mcb-brand-eyebrow">MEDIA LIBRARY</span>
          </span>
        </div>
        <div className="mcb-searchwrap">
          <div className="mcb-searchbox">
            <span className="mcb-search-icon">
              <IconSearch size={17} />
            </span>
            <input
              ref={searchRef}
              className="mcb-search"
              type="search"
              value={searchInput}
              placeholder="搜索标题、文字稿、笔记与评论…"
              aria-label="搜索收藏"
              onChange={(event) => {
                const value = event.target.value
                setSearchInput(value)
                if (value.trim() === '') setQuery('')
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.preventDefault()
                  event.stopPropagation()
                  if (searchInput !== '') clearSearch()
                  else {
                    try {
                      event.currentTarget.blur()
                    } catch {
                      // ignore
                    }
                  }
                }
              }}
            />
            {searchInput !== '' ? (
              <button
                type="button"
                className="mcb-iconbtn mcb-search-clear"
                aria-label="清除搜索"
                title="清除搜索 (Esc)"
                onClick={clearSearch}
              >
                <IconClose size={14} />
              </button>
            ) : (
              <span className="mcb-search-kbd" aria-hidden="true">⌘ K</span>
            )}
          </div>
          <div className="mcb-search-scope">
            {query !== '' || searchInput.trim() !== '' ? (
              effectiveAll ? (
                <span>正在搜索全部收藏</span>
              ) : (
                <span>在「{searchScopeName}」中搜索</span>
              )
            ) : (
              <span>搜索标题、博主、分类、标签、文字稿、笔记与已采集的评论</span>
            )}
            {!tagCenterOpen && scope.kind !== 'all' ? (
              <button
                type="button"
                className="mcb-linkbtn"
                onClick={() => setSearchAll((value) => !value)}
                aria-pressed={searchAll}
              >
                {effectiveAll ? '只在当前分类' : '搜索全部收藏'}
              </button>
            ) : null}
          </div>
        </div>
        <div className="mcb-topactions">
          <button
            type="button"
            className="mcb-btn mcb-topbtn"
            onClick={() => setTasksOpen(true)}
            title="查看任务与失败恢复"
            aria-label={`任务 ${taskCount}`}
          >
            <IconTasks size={15} />
            <span className="mcb-topbtn-label">任务</span>
            <span className="mcb-countpill">{taskCount}</span>
          </button>
          <button
            type="button"
            className="mcb-btn mcb-topbtn"
            onClick={() => void askCollection()}
            disabled={askBusy}
            title="针对当前范围或标签打开一段 DSH 原生对话"
          >
            <IconChat size={15} />
            {askBusy ? '正在打开…' : '问这份收藏'}
          </button>
          <button
            type="button"
            className="mcb-btn mcb-btn-ghost mcb-topbtn mcb-settingbtn"
            aria-label="设置"
            onClick={() => openSettings('collection')}
          >
            <IconSettings size={16} />
            <span>设置</span>
          </button>
          <button type="button" className="mcb-btn mcb-btn-primary" onClick={() => setAddOpen(true)}>
            <IconPlus size={14} /> 添加内容
          </button>
        </div>
      </header>

      {loadError ? (
        <div className="mcb-notice" data-tone="warn" role="status">
          <span className="mcb-notice-text">刷新资料库失败：{loadError}（当前显示上次读取的内容）</span>
          <button type="button" className="mcb-btn mcb-btn-sm" onClick={() => void refresh()}>
            重试
          </button>
        </div>
      ) : null}

      {snapshot.migration !== undefined && snapshot.migration.dismissed !== true ? (
        <div className="mcb-notice mcb-migration-note" role="status">
          <span className="mcb-notice-text">
            整理结构已升级：{snapshot.migration.categoriesMigrated} 个旧分类已转为全局分类；已从原始文案提取 {snapshot.migration.hashtagsExtracted} 个话题标签。
            {snapshot.migration.duplicateGroups.length > 0
              ? `发现 ${snapshot.migration.duplicateGroups.length} 组同名分类，已保留为带原博主标识的独立分类，可在迁移详情里决定是否合并。`
              : ''}
          </span>
          <span className="mcb-notice-actions">
            <button type="button" className="mcb-btn mcb-btn-sm" onClick={() => setMigrationOpen(true)}>
              查看迁移详情
            </button>
            <button type="button" className="mcb-linkbtn" onClick={() => void dismissMigrationNotice()}>
              知道了
            </button>
          </span>
        </div>
      ) : null}

      <div className="mcb-main" data-detail={selectedId ? 'open' : 'closed'} data-nav-collapsed={navCollapsed ? 'true' : 'false'}>
        <aside id="mcb-library-nav" className="mcb-tree" data-open={treeOpen ? 'true' : 'false'} aria-label="收藏目录">
          <div className="mcb-tree-section">浏览</div>
          <button
            type="button"
            className="mcb-tree-row mcb-navrow"
            data-selected={
              !tagCenterOpen && sameScope(scope, { kind: 'all' }) && filters.status !== 'incomplete' ? 'true' : undefined
            }
            aria-current={
              !tagCenterOpen && sameScope(scope, { kind: 'all' }) && filters.status !== 'incomplete' ? 'page' : undefined
            }
            onClick={() => selectScope({ kind: 'all' })}
          >
            <IconFolder size={15} />
            <span className="mcb-tree-name">全部收藏</span>
            <span className="mcb-tree-count">{snapshot.counts?.all ?? allEntries.length}</span>
          </button>
          <button
            type="button"
            className="mcb-tree-row mcb-navrow"
            data-selected={
              !tagCenterOpen && sameScope(scope, { kind: 'all' }) && filters.status === 'incomplete' ? 'true' : undefined
            }
            aria-current={
              !tagCenterOpen && sameScope(scope, { kind: 'all' }) && filters.status === 'incomplete' ? 'page' : undefined
            }
            onClick={() => {
              selectScope({ kind: 'all' })
              setFilters((prev) => {
                const next: EntryFilters = { ...prev }
                if (prev.status === 'incomplete') delete next.status
                else next.status = 'incomplete'
                return next
              })
            }}
          >
            <span className="mcb-tree-dot" aria-hidden="true" />
            <span className="mcb-tree-name">待整理</span>
            <span className="mcb-tree-navbadge">{allEntries.filter((entry) => statusFilterKind(entry) === 'incomplete').length}</span>
          </button>
          <button
            type="button"
            className="mcb-tree-row mcb-navrow"
            data-selected={tagCenterOpen ? 'true' : undefined}
            aria-current={tagCenterOpen ? 'page' : undefined}
            onClick={enterTagCenterFromNav}
          >
            <IconTag size={13} />
            <span className="mcb-tree-name">标签中心</span>
          </button>

          <div className="mcb-tree-heading">
            <span className="mcb-tree-section">分类</span>
            <button
              type="button"
              className="mcb-iconbtn mcb-tree-add"
              aria-label="新建分类"
              title="新建分类"
              onClick={() => setDialog({ kind: 'newCategory' })}
            >
              <IconPlus size={13} />
            </button>
          </div>
          <div
            role="button"
            tabIndex={0}
            className="mcb-tree-row mcb-tree-system"
            aria-selected={!tagCenterOpen && sameScope(scope, { kind: 'uncategorized' })}
            data-selected={!tagCenterOpen && sameScope(scope, { kind: 'uncategorized' }) ? 'true' : undefined}
            data-node="uncategorized"
            onClick={() => selectScope({ kind: 'uncategorized' })}
            onKeyDown={(event) => {
              if (event.target !== event.currentTarget) return
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                selectScope({ kind: 'uncategorized' })
              }
            }}
          >
            <IconInbox size={13} />
            <span className="mcb-tree-name">未归类</span>
            <button
              type="button"
              className="mcb-tree-info"
              aria-label="未归类是什么？"
              title="还没有选择分类的收藏。给一条收藏选好分类后，它就会离开这里。"
              onClick={(event) => {
                event.stopPropagation()
                notify('info', '未归类是还没有选择分类的收藏。打开卡片上的分类按钮选好分类后，它就会离开这里。')
              }}
              onKeyDown={(event) => event.stopPropagation()}
            >
              ⓘ
            </button>
            <span className="mcb-tree-count">{snapshot.counts?.uncategorized ?? 0}</span>
          </div>
          {categories.map((category) => {
            const categoryScope: CollectionScope = { kind: 'category', categoryId: category.id }
            return (
              <div
                key={category.id}
                className="mcb-tree-row"
                role="button"
                tabIndex={0}
                aria-selected={!tagCenterOpen && sameScope(scope, categoryScope)}
                data-selected={!tagCenterOpen && sameScope(scope, categoryScope) ? 'true' : undefined}
                data-node={'category:' + category.id}
                onClick={() => selectScope(categoryScope)}
                onKeyDown={(event) => {
                  if (event.target !== event.currentTarget) return
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    selectScope(categoryScope)
                  }
                }}
              >
                <span className="mcb-tree-spacer" />
                <span className="mcb-tree-name">{category.name}</span>
                <span className="mcb-tree-count">{snapshot.counts?.byCategory?.[category.id] ?? 0}</span>
                <MenuTrigger
                  label="…"
                  menuLabel={`分类「${category.name}」的操作`}
                  className="mcb-iconbtn mcb-tree-more"
                  items={categoryMenu(category)}
                />
              </div>
            )
          })}
          {categories.length === 0 ? <div className="mcb-tree-empty">还没有分类。新建分类后，在卡片上点分类名即可移入。</div> : null}

          <button
            type="button"
            className="mcb-tree-section mcb-tree-group"
            aria-expanded={sourceOpen}
            onClick={() => setSourceOpen((value) => !value)}
          >
            <span>来源</span>
            <span className="mcb-tree-group-caret" aria-hidden="true">{sourceOpen ? '⌃' : '⌄'}</span>
          </button>
          {sourceOpen ? (
            <div role="group" aria-label="来源">
              {channels.length === 0 ? (
                <div className="mcb-tree-empty">还没有来源内容。添加收藏后，平台和博主会出现在这里。</div>
              ) : null}
              {channels.map((channel) => {
                const channelKey = 'channel:' + channel.platform
                const channelCollapsed = collapsed[channelKey] === true
                const channelScope: CollectionScope = { kind: 'channel', platform: channel.platform }
                return (
                  <React.Fragment key={channel.platform}>
                    <div
                      className="mcb-tree-row"
                      role="button"
                      tabIndex={0}
                      aria-expanded={!channelCollapsed}
                      aria-selected={!tagCenterOpen && sameScope(scope, channelScope)}
                      data-selected={!tagCenterOpen && sameScope(scope, channelScope) ? 'true' : undefined}
                      data-node={'channel:' + channel.platform}
                      onClick={() => selectScope(channelScope)}
                      onKeyDown={(event) => {
                        if (event.target !== event.currentTarget) return
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          selectScope(channelScope)
                        }
                      }}
                    >
                      <button
                        type="button"
                        className="mcb-tree-caret"
                        data-open={channelCollapsed ? 'false' : 'true'}
                        aria-label={channelCollapsed ? `展开 ${platformLabel(channel.platform)}` : `折叠 ${platformLabel(channel.platform)}`}
                        title={channelCollapsed ? '展开' : '折叠'}
                        onClick={(event) => {
                          event.stopPropagation()
                          setCollapsed((prev) => ({ ...prev, [channelKey]: !channelCollapsed }))
                        }}
                      >
                        ›
                      </button>
                      <span className="mcb-tree-name">{platformLabel(channel.platform)}</span>
                      <span className="mcb-tree-count">{channel.count}</span>
                    </div>
                    {!channelCollapsed
                      ? channel.creators.map((creator) => {
                          const creatorKey = 'creator:' + creator.id
                          const creatorCollapsed = collapsed[creatorKey] === true
                          const creatorScope: CollectionScope = { kind: 'creator', creatorId: creator.id }
                          return (
                            <div
                              key={creator.id}
                              className="mcb-tree-row"
                              role="button"
                              tabIndex={0}
                              aria-expanded={!creatorCollapsed}
                              aria-selected={!tagCenterOpen && sameScope(scope, creatorScope)}
                              data-depth={1}
                              data-selected={!tagCenterOpen && sameScope(scope, creatorScope) ? 'true' : undefined}
                              data-node={'creator:' + creator.id}
                              onClick={() => selectScope(creatorScope)}
                              onKeyDown={(event) => {
                                if (event.target !== event.currentTarget) return
                                if (event.key === 'Enter' || event.key === ' ') {
                                  event.preventDefault()
                                  selectScope(creatorScope)
                                }
                              }}
                            >
                              <button
                                type="button"
                                className="mcb-tree-caret"
                                data-open={creatorCollapsed ? 'false' : 'true'}
                                aria-label={creatorCollapsed ? `展开 ${creator.name}` : `折叠 ${creator.name}`}
                                title={creatorCollapsed ? '展开' : '折叠'}
                                onClick={(event) => {
                                  event.stopPropagation()
                                  setCollapsed((prev) => ({ ...prev, [creatorKey]: !creatorCollapsed }))
                                }}
                              >
                                ›
                              </button>
                              <span className="mcb-tree-name">{creator.name}</span>
                              <span className="mcb-tree-count">{snapshot.counts?.byCreator?.[creator.id] ?? 0}</span>
                              <MenuTrigger
                                label="…"
                                menuLabel={`${creator.name} 的博主操作`}
                                className="mcb-iconbtn mcb-tree-more"
                                items={creatorMenu(creator)}
                              />
                            </div>
                          )
                        })
                      : null}
                  </React.Fragment>
                )
              })}
            </div>
          ) : null}
          <div className="mcb-tree-footer" aria-label="本地保存说明">
            <IconCheck size={14} />
            <div className="mcb-tree-footer-main">
              <span className="mcb-tree-footer-title">内容只保存在这台设备</span>
              <span className="mcb-tree-footer-sub">由 DSH 资料库管理 · 不同步</span>
            </div>
            {navCollapsed ? null : (
              <button
                type="button"
                className="mcb-iconbtn mcb-tree-collapse"
                aria-expanded={true}
                aria-controls="mcb-library-nav"
                aria-label="收起目录"
                title="收起目录"
                onClick={() => setNavCollapsed(true)}
              >
                <IconSidebar size={14} opened={true} />
              </button>
            )}
          </div>
        </aside>
        {treeOpen ? (
          <button type="button" className="mcb-tree-scrim" aria-label="关闭分类树" onClick={() => setTreeOpen(false)} />
        ) : null}

        <section className="mcb-content" aria-label="收藏内容">
          {query !== '' ? (
            renderSearch()
          ) : (
            <React.Fragment>
              {tagCenterOpen ? (
                <TagCenterOverview
                  tags={tags}
                  baseEntries={tagBaseEntries}
                  selectedTagIds={selectedTagIds}
                  match={tagMatch}
                  rangeKey={tagRangeKey}
                  rangeLabel={scopeLabel(tagRange, creators, categories, tags)}
                  rangeOptions={tagRangeOptions}
                  filteredCount={filtered.length}
                  onRangeChange={(next) => setTagRange(toSearchScope(next))}
                  onToggleTag={toggleSelectedTag}
                  onClearTags={() => {
                    setSelectedTagIds([])
                    setTagMatch('any')
                  }}
                  onMatchChange={setTagMatch}
                  onExit={exitTagCenter}
                />
              ) : (
                <div className="mcb-content-head">
                  <div className="mcb-crumb">
                    <span className="mcb-crumb-eyebrow">LIBRARY  /  {pathSegments.join('  /  ')}</span>
                    <h2 className="mcb-crumb-name">{pathSegments[pathSegments.length - 1] || '收藏资料库'}</h2>
                    <span className="mcb-crumb-count">
                      {headerCount} 条{filterCount > 0 ? '  ·  已筛选' : ''}
                    </span>
                  </div>
                  <div className="mcb-headactions">
                    <button type="button" className="mcb-btn mcb-btn-ghost mcb-btn-sm" onClick={() => setDialog({ kind: 'newCategory' })}>
                      <IconPlus size={13} /> 新建分类
                    </button>
                  </div>
                </div>
              )}

              <div className="mcb-toolbar">
                <button
                  type="button"
                  className="mcb-btn mcb-btn-sm"
                  aria-expanded={filterPanel}
                  onClick={() => setFilterPanel((value) => !value)}
                >
                  <IconFilter size={14} /> 筛选{filterCount > 0 ? ` ${filterCount}` : ''}
                </button>
                {filterCount > 0 ? (
                  <button type="button" className="mcb-btn mcb-btn-ghost mcb-btn-sm" onClick={clearFilters}>
                    清除全部
                  </button>
                ) : null}
                <span className="mcb-toolbar-spacer" />
                <label className="mcb-sortlabel">
                  排序
                  <select
                    className="mcb-select"
                    value={sort}
                    aria-label="排序方式"
                    onChange={(event) => setSort(event.target.value as SortKey)}
                  >
                    <option value="collected-desc">最近收藏</option>
                    <option value="published-desc">最新发布</option>
                    <option value="published-asc">最早发布</option>
                    <option value="title-asc">标题</option>
                  </select>
                </label>
                <div className="mcb-seg" role="group" aria-label="查看方式">
                  <button
                    type="button"
                    data-on={view === 'list' ? 'true' : 'false'}
                    aria-pressed={view === 'list'}
                    onClick={() => setView('list')}
                  >
                    <IconList size={14} /> 列表
                  </button>
                  <button
                    type="button"
                    data-on={view === 'wall' ? 'true' : 'false'}
                    aria-pressed={view === 'wall'}
                    onClick={() => setView('wall')}
                  >
                    <IconGrid size={14} /> 封面墙
                  </button>
                </div>
              </div>

              {filterCount > 0 ? (
                <div className="mcb-chips" aria-label="已启用的筛选条件">
                  {chips.map((chip) => (
                    <button
                      key={chip.key}
                      type="button"
                      className="mcb-chip-remove"
                      title={`移除筛选：${chip.label}`}
                      aria-label={`移除筛选：${chip.label}`}
                      onClick={() => setFilters((prev) => removeFilterChip(prev, chip.key))}
                    >
                      {chip.label}
                      <span className="mcb-chip-x" aria-hidden="true">
                        ×
                      </span>
                    </button>
                  ))}
                  <button type="button" className="mcb-linkbtn" style={{ fontSize: 12 }} onClick={clearFilters}>
                    清除全部
                  </button>
                </div>
              ) : null}

              {filterPanel ? renderFilterPanel() : null}

              {filtered.length === 0 ? (
                emptyKind ? (
                  renderEmpty(emptyKind)
                ) : null
              ) : view === 'list' ? (
                <ul className="mcb-cards" aria-label="收藏列表">
                  {filtered.map((entry) => (
                    <li className="mcb-cards-item" key={entry.id}>
                      <EntryCard
                        entry={entry}
                        view="list"
                        selected={selectedId === entry.id}
                        creatorName={creatorById.get(entry.creatorId ?? '')?.name ?? entry.authorName ?? '未知博主'}
                        categoryNames={entry.categoryIds.map((id) => categoryById.get(id)?.name ?? '未知分类')}
                        tagById={tagById}
                        suggestBusy={suggestBusyId === entry.id}
                        onOpen={(id) => openEntry(id)}
                        onToggleStar={(item) => void toggleStar(item)}
                        onAdopt={(item) => void adoptSuggestion(item)}
                        onRegenerate={(item) => void regenerateSuggestion(item)}
                        onChangeCategory={openChangeCategory}
                        onOpenTag={openTagFromCard}
                      />
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="mcb-wall" role="list" aria-label="收藏封面墙">
                  {filtered.map((entry) => (
                    <EntryCard
                      key={entry.id}
                      entry={entry}
                      view="wall"
                      selected={selectedId === entry.id}
                      creatorName={creatorById.get(entry.creatorId ?? '')?.name ?? entry.authorName ?? '未知博主'}
                      categoryNames={entry.categoryIds.map((id) => categoryById.get(id)?.name ?? '未知分类')}
                      tagById={tagById}
                      suggestBusy={suggestBusyId === entry.id}
                      onOpen={(id) => openEntry(id)}
                      onToggleStar={(item) => void toggleStar(item)}
                      onAdopt={(item) => void adoptSuggestion(item)}
                      onRegenerate={(item) => void regenerateSuggestion(item)}
                      onChangeCategory={openChangeCategory}
                      onOpenTag={openTagFromCard}
                    />
                  ))}
                </div>
              )}
            </React.Fragment>
          )}
        </section>

        {selectedId ? (
          <React.Fragment>
            <div
              className="mcb-detail-scrim"
              data-expanded={expanded ? 'true' : undefined}
              aria-hidden="true"
              onClick={closeDetail}
            />
            <DetailPanel
              api={api}
              ctx={ctx}
              entryId={selectedId}
              summaryTitle={entryById.get(selectedId) ? entryTitle(entryById.get(selectedId)) : undefined}
              focusHint={focusHint}
              expanded={expanded}
              onToggleExpanded={() => setExpanded((value) => !value)}
              onClose={closeDetail}
              onDeleted={() => {
                lastClosedRef.current = null
                setSelectedId(null)
                setFocusHint(null)
                setExpanded(false)
                notify('ok', '已删除这条收藏')
                void refresh()
              }}
              onOpenSettings={(group) => openSettings(group)}
              onChanged={refresh}
              refreshToken={snapshot.revision ?? 0}
              notify={notify}
              categories={categories}
              tags={tags}
              modelAvailable={snapshot.health?.model?.status === 'ready'}
            />
          </React.Fragment>
        ) : null}

        {notice ? (
          <div className="mcb-island-wrap">
            <div
              key={notice.id}
              className="mcb-island"
              data-tone={notice.kind}
              role={notice.kind === 'error' ? 'alert' : 'status'}
            >
              <span className="mcb-island-mark" aria-hidden="true">
                {notice.kind === 'ok' ? (
                  <IconCheck size={12} />
                ) : notice.kind === 'error' ? (
                  <span className="mcb-island-bang">!</span>
                ) : (
                  <span className="mcb-island-dot" />
                )}
              </span>
              <span className="mcb-island-text">{notice.text}</span>
              <button
                type="button"
                className="mcb-island-close"
                aria-label="关闭提示"
                title="关闭提示"
                onClick={() => setNotice(null)}
              >
                <IconClose size={12} />
              </button>
            </div>
          </div>
        ) : null}
      </div>

      <MenuHost />

      {addOpen ? (
        <AddDialog
          api={api}
          onClose={() => setAddOpen(false)}
          onImported={handleImported}
          onViewEntry={(entryId) => {
            setAddOpen(false)
            openEntry(entryId)
          }}
        />
      ) : null}

      {tasksOpen ? (
        <TasksDrawer
          api={api}
          snapshot={snapshot}
          onClose={() => setTasksOpen(false)}
          onChanged={refresh}
          onOpenSettings={(group) => {
            setTasksOpen(false)
            openSettings(group)
          }}
          onOpenEntry={(entryId) => {
            setTasksOpen(false)
            openEntry(entryId)
          }}
        />
      ) : null}

      {cardDialog ? (
        <Modal
          title="类别范围资料卡"
          onClose={() => setCardDialog(null)}
          size="md"
          footer={
            <>
              <button type="button" className="mcb-btn mcb-btn-ghost" onClick={() => setCardDialog(null)}>
                关闭
              </button>
              <button type="button" className="mcb-btn mcb-btn-primary" onClick={() => void copyCardDialog()}>
                <IconCopy size={14} /> {cardCopy === 'ok' ? '已复制资料卡' : '复制资料卡'}
              </button>
            </>
          }
        >
          <p className="mcb-modal-desc">
            没有检测到 DSH 会话服务，暂时无法自动打开原生对话。可以复制下面的资料卡内容，在任意 DSH 对话里粘贴使用；范围始终是当前分类节点，不包含搜索词或筛选条件。
          </p>
          <p className="mcb-hint-text">{cardDialog.completeness}</p>
          <pre className="mcb-pre">{cardDialog.card}</pre>
          {cardCopy === 'error' ? (
            <p className="mcb-error-text" role="alert">
              复制失败，请手动选择文本复制。
            </p>
          ) : null}
        </Modal>
      ) : null}

      {helpOpen ? (
        <Modal title="支持的链接" onClose={() => setHelpOpen(false)} size="sm">
          <p className="mcb-modal-desc">把整段分享文案或链接粘贴到「添加内容」里，会自动提取其中的链接：</p>
          <ul className="mcb-bullets">
            <li>抖音视频链接：www.douyin.com/video/… 或分享短链 v.douyin.com/…</li>
            <li>抖音博主主页链接：www.douyin.com/user/…（当前还不能读取主页视频列表，可先收藏单条视频链接）</li>
            <li>一段带上述链接的分享文字（不需要手动清理文案）</li>
          </ul>
          <p className="mcb-hint-text">预览阶段会显示真实可得的标题、作者、封面等信息；取不到的字段不会编造。链接无法识别时会在输入框下方就地说明，并保留你的输入。</p>
          <div className="mcb-modal-foot">
            <button type="button" className="mcb-btn mcb-btn-ghost" onClick={() => setHelpOpen(false)} data-autofocus>
              关闭
            </button>
            <button
              type="button"
              className="mcb-btn mcb-btn-primary"
              onClick={() => {
                setHelpOpen(false)
                setAddOpen(true)
              }}
            >
              去添加内容
            </button>
          </div>
        </Modal>
      ) : null}

      {migrationOpen && snapshot.migration !== undefined ? (
        <Modal
          title="整理结构已升级"
          onClose={() => setMigrationOpen(false)}
          size="md"
          footer={
            <button type="button" className="mcb-btn mcb-btn-ghost" onClick={() => setMigrationOpen(false)} data-autofocus>
              关闭
            </button>
          }
        >
          <p className="mcb-modal-desc">
            原来的 {snapshot.migration.categoriesMigrated} 个博主分类已转为全局分类；旧未归类条目保留为“未归类”的明确决定，不会自动重新归类。
            已从原始文案中提取 {snapshot.migration.hashtagsExtracted} 个话题标签（词表新增 {snapshot.migration.tagsCreated} 个标签）。AI 内容标签不会在升级时静默调用模型。
          </p>
          {snapshot.migration.duplicateGroups.length > 0 ? (
            <div className="mcb-migration-groups">
              <h4>同名分类</h4>
              <p className="mcb-hint-text">迁移不会自动合并同名分类。确认成员和影响范围后，才会合并为一个全局分类；也可以不合并，保留带来源标识的独立分类。</p>
              {snapshot.migration.duplicateGroups.map((group) => (
                <div className="mcb-migration-group" key={group.baseName + group.members.map((member) => member.categoryId).join(',')}>
                  <div className="mcb-migration-group-name">{group.baseName}</div>
                  <ul className="mcb-bullets">
                    {group.members.map((member) => (
                      <li key={member.categoryId}>
                        {member.name}
                        {member.creatorName ? `（原博主：${member.creatorName}）` : ''} · {member.entryCount} 条
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    className="mcb-btn mcb-btn-sm"
                    onClick={() => void mergeMigrationGroup(group.members, group.baseName)}
                  >
                    合并这组同名分类为「{group.baseName}」
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="mcb-hint-text">没有待确认的同名分类。</p>
          )}
          {snapshot.migration.backupPath ? (
            <p className="mcb-hint-text">升级前备份：{snapshot.migration.backupPath}</p>
          ) : null}
        </Modal>
      ) : null}

      {dialog?.kind === 'newCategory' ? (
        <PromptDialog
          title="新建分类"
          label="分类名称"
          placeholder="例如：商业观察"
          confirmText="新建分类"
          description="分类属于整个收藏库；同名分类会复用已有项。创建后可把任意收藏移入。"
          onCancel={() => setDialog(null)}
          onSubmit={async (name) => {
            const res = await api.createCategory({ name })
            await refresh()
            setDialog(null)
            if (res.category?.id) {
              setScope({ kind: 'category', categoryId: res.category.id })
              setTagCenterOpen(false)
            }
            notify('ok', `已新建分类「${res.category?.name ?? name}」`)
          }}
        />
      ) : null}

      {dialog?.kind === 'renameCategory' ? (
        <PromptDialog
          title="重命名分类"
          label="分类名称"
          initialValue={dialog.currentName}
          confirmText="保存名称"
          description="重命名立即作用于这个分类下的所有条目；不能改成与其他分类相同的名称。"
          onCancel={() => setDialog(null)}
          onSubmit={async (name) => {
            await api.renameCategory({ id: dialog.categoryId, name })
            await refresh()
            setDialog(null)
            notify('ok', '分类已重命名')
          }}
        />
      ) : null}

      {dialog?.kind === 'deleteCategory' ? (
        <DeleteCategoryDialog
          category={dialog.category}
          count={snapshot.counts?.byCategory?.[dialog.category.id] ?? scoped.filter((entry) => entry.categoryIds.includes(dialog.category.id)).length}
          siblings={categories}
          onCancel={() => setDialog(null)}
          onConfirm={async (moveTo) => {
            await api.deleteCategory({ id: dialog.category.id, ...(moveTo !== undefined ? { moveTo } : {}) })
            await refresh()
            setScope((prev) =>
              prev.kind === 'category' && prev.categoryId === dialog.category.id ? { kind: 'all' } : prev,
            )
            setTagRange((prev) => (prev.kind === 'category' && prev.categoryId === dialog.category.id ? { kind: 'all' } : prev))
            setDialog(null)
            notify('ok', `已删除分类「${dialog.category.name}」，收藏未被删除`)
          }}
        />
      ) : null}

      {dialog?.kind === 'changeCategory' ? (
        <CategoryChooserDialog
          entryId={dialog.entryId}
          entryTitle={dialog.title}
          currentCategoryIds={dialog.currentCategoryIds}
          categories={categories}
          api={api}
          onClose={() => setDialog(null)}
          onChanged={async () => {
            await refresh()
          }}
        />
      ) : null}
    </div>
  )
}
