/**
 * Board page: top bar (search + task/settings/add actions), library tree
 * (全部收藏 / 待整理 / 渠道 → 博主 → 主题), content area (filters, sort, list or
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
  Theme,
} from '../types.js'
import { AddDialog } from './add-dialog.js'
import { boardServices, openNativeConversation } from './conversation.js'
import { DetailPanel } from './detail.js'
import { SettingsPage } from './settings.js'
import { TasksDrawer } from './tasks.js'
import { consumeBoardIntent, subscribeBoardIntent, type BoardNavIntent } from './nav.js'
import {
  IconCheck,
  IconClose,
  IconCopy,
  IconFilter,
  IconGrid,
  IconList,
  IconMenu,
  IconNote,
  IconPlus,
  IconSearch,
  IconStar,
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
  themeSort,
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
  ThemeChooserDialog,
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
  themeName: string
  suggestBusy: boolean
  onOpen: (entryId: string) => void
  onToggleStar: (entry: EntrySummary) => void
  onAdopt: (entry: EntrySummary) => void
  onRegenerate: (entry: EntrySummary) => void
  onChangeTheme: (entry: EntrySummary) => void
}

function EntryCard(props: EntryCardProps): React.ReactElement {
  const { entry, view } = props
  const title = entryTitle(entry)
  const parts = statusParts(entry)
  const collected = formatDate(entry.collectedAt)
  const themeName = entry.themeId ? props.themeName : '待整理'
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
      onChangeTheme={() => props.onChangeTheme(entry)}
    />
  )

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
        <Cover url={entry.coverUrl} size={26} />
        <h3 className="mcb-cardtitle">{title}</h3>
        <div className="mcb-cardmeta">
          <span>{props.creatorName}</span>
          <span className="mcb-dot">·</span>
          <span>{themeName}</span>
        </div>
        <div className="mcb-cardstatus">
          {parts.map((part) => (
            <span key={part.key} className="mcb-chip" data-tone={part.tone}>
              {part.label}
            </span>
          ))}
        </div>
        {suggestion}
        <div className="mcb-wallfoot">
          <span className="mcb-cardmeta">收藏于 {collected || '日期未知'}</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            {noteFlag}
            {starButton}
          </span>
        </div>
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
      <Cover url={entry.coverUrl} />
      <div className="mcb-cardmain">
        <h3 className="mcb-cardtitle">{title}</h3>
        <div className="mcb-cardmeta">
          <span>{props.creatorName}</span>
          <span className="mcb-dot">·</span>
          <span>{themeName}</span>
          <span className="mcb-dot">·</span>
          <span>收藏于 {collected || '日期未知'}</span>
        </div>
        <div className="mcb-cardstatus">
          {parts.map((part) => (
            <span key={part.key} className="mcb-chip" data-tone={part.tone}>
              {part.label}
            </span>
          ))}
        </div>
        {suggestion}
      </div>
      <div className="mcb-cardaside">
        {starButton}
        {noteFlag}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Delete-theme dialog
// ---------------------------------------------------------------------------

function DeleteThemeDialog(props: {
  theme: Theme
  count: number
  siblings: Theme[]
  onCancel: () => void
  onConfirm: (moveTo: { kind: 'theme'; themeId: string } | { kind: 'unsorted' }) => Promise<void>
}): React.ReactElement {
  const candidates = props.siblings.filter((theme) => theme.id !== props.theme.id)
  const [choice, setChoice] = React.useState<'move' | 'unsorted' | null>(null)
  const [target, setTarget] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')
  const mountedRef = React.useRef(true)
  React.useEffect(() => {
    return () => {
      mountedRef.current = false
    }
  }, [])
  const moveTo = choice === 'move' ? (target !== '' ? { kind: 'theme' as const, themeId: target } : null) : choice === 'unsorted' ? { kind: 'unsorted' as const } : null
  const confirm = async (): Promise<void> => {
    if (!moveTo || busy) return
    setBusy(true)
    setError('')
    try {
      await props.onConfirm(moveTo)
    } catch (err) {
      if (mountedRef.current) {
        setError(errorMessage(err))
        setBusy(false)
      }
    }
  }
  return (
    <Modal
      title={`删除主题「${props.theme.name}」？`}
      onClose={props.onCancel}
      dismissable={!busy}
      size="sm"
      footer={
        <>
          <button type="button" className="mcb-btn mcb-btn-ghost" onClick={props.onCancel} disabled={busy} data-autofocus>
            取消
          </button>
          <button type="button" className="mcb-btn mcb-btn-danger" onClick={() => void confirm()} disabled={busy || !moveTo}>
            {busy ? '处理中…' : '删除主题'}
          </button>
        </>
      }
    >
      <p className="mcb-modal-desc">
        这个主题下有 {props.count} 条收藏。删除主题不会删除这些收藏；请选择它们要移去哪里：
      </p>
      <div className="mcb-options" role="radiogroup" aria-label="删除主题后收藏的去处">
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
          <span className="mcb-option-name">移到另一个主题</span>
          {candidates.length === 0 ? <span className="mcb-option-tag">这个博主没有其他主题</span> : null}
        </button>
        {choice === 'move' && candidates.length > 0 ? (
          <select
            className="mcb-select"
            aria-label="目标主题"
            value={target}
            onChange={(event) => setTarget(event.target.value)}
            disabled={busy}
          >
            <option value="">选择目标主题…</option>
            {candidates.map((theme) => (
              <option key={theme.id} value={theme.id}>
                {theme.name}
              </option>
            ))}
          </select>
        ) : null}
        <button
          type="button"
          role="radio"
          aria-checked={choice === 'unsorted'}
          className="mcb-option"
          data-selected={choice === 'unsorted' ? 'true' : undefined}
          disabled={busy}
          onClick={() => {
            setChoice('unsorted')
            setError('')
          }}
        >
          <span aria-hidden="true">{choice === 'unsorted' ? '●' : '○'}</span>
          <span className="mcb-option-name">移回待整理</span>
        </button>
      </div>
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
  | { kind: 'newTheme'; creatorId: string; creatorName: string }
  | { kind: 'renameTheme'; themeId: string; currentName: string }
  | { kind: 'deleteTheme'; theme: Theme }
  | {
      kind: 'changeTheme'
      entryId: string
      title: string
      creatorId?: string
      creatorName?: string
      currentThemeId: string | null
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

  // ---- navigation intents from the conversation dock ----
  React.useEffect(() => {
    const applyIntent = (intent: BoardNavIntent | null): void => {
      if (!intent || !intent.entryId) return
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
      setSelectedId(intent.entryId)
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
  const themes = React.useMemo(() => (snapshot?.themes ?? []).slice().sort(themeSort), [snapshot?.themes])
  const themeById = React.useMemo(() => {
    const map = new Map<string, Theme>()
    for (const theme of themes) map.set(theme.id, theme)
    return map
  }, [themes])
  const creatorById = React.useMemo(() => {
    const map = new Map<string, Creator>()
    for (const creator of creators) map.set(creator.id, creator)
    return map
  }, [creators])
  const themesByCreator = React.useMemo(() => {
    const map = new Map<string, Theme[]>()
    for (const theme of themes) {
      const list = map.get(theme.creatorId)
      if (list) list.push(theme)
      else map.set(theme.creatorId, [theme])
    }
    return map
  }, [themes])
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
      const visible = list.filter(
        (creator) => (snapshot?.counts?.byCreator?.[creator.id] ?? 0) > 0 || (themesByCreator.get(creator.id)?.length ?? 0) > 0,
      )
      const count = snapshot?.counts?.byChannel?.[platform] ?? 0
      if (count > 0 || visible.length > 0) out.push({ platform, creators: visible, count })
    }
    return out
  }, [creators, snapshot?.counts, themesByCreator])

  // ---- derived view data ----
  const allEntries = React.useMemo(() => snapshot?.entries ?? [], [snapshot])
  const scoped = React.useMemo(() => allEntries.filter((entry) => inScope(entry, scope)), [allEntries, scope])
  const filterCount = countActiveFilters(filters)
  const filtersKey = JSON.stringify(filters)
  const filtered = React.useMemo(
    () => sortEntries(applyFilters(scoped, filters), sort),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scoped, filtersKey, sort],
  )
  const chips = filterChips(filters)
  const scopeForSearch = React.useMemo(() => toSearchScope(scope), [scope])
  const effectiveAll = searchAll || scope.kind === 'all'
  const pathSegments = React.useMemo(() => scopePath(scope, creators, themes), [scope, creators, themes])
  const nodeName = pathSegments.length > 0 ? pathSegments[pathSegments.length - 1] : '全部收藏'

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
      notify('ok', '已采用主题建议')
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
      notify('info', '已开始重新生成主题建议')
    } catch (err) {
      notify('error', errorMessage(err))
    } finally {
      setSuggestBusyId(null)
    }
  }

  const openChangeTheme = (entry: EntrySummary): void => {
    const creator = entry.creatorId ? creatorById.get(entry.creatorId) : undefined
    setDialog({
      kind: 'changeTheme',
      entryId: entry.id,
      title: entryTitle(entry),
      creatorId: entry.creatorId,
      creatorName: creator?.name ?? entry.authorName,
      currentThemeId: entry.themeId,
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

  const moveTheme = async (theme: Theme, direction: -1 | 1): Promise<void> => {
    const siblings = (themesByCreator.get(theme.creatorId) ?? []).slice().sort(themeSort)
    const index = siblings.findIndex((item) => item.id === theme.id)
    const target = index + direction
    if (index < 0 || target < 0 || target >= siblings.length) return
    const ordered = siblings.slice()
    const tmp = ordered[index]
    ordered[index] = ordered[target]
    ordered[target] = tmp
    try {
      await api.reorderThemes({ creatorId: theme.creatorId, orderedIds: ordered.map((item) => item.id) })
      await refresh()
    } catch (err) {
      notify('error', errorMessage(err))
    }
  }

  const creatorMenu = (creator: Creator): MenuItemDef[] => {
    const siblings = creators.filter((item) => item.platform === creator.platform)
    const index = siblings.findIndex((item) => item.id === creator.id)
    return [
      {
        key: 'new-theme',
        label: '新建主题…',
        onSelect: () => setDialog({ kind: 'newTheme', creatorId: creator.id, creatorName: creator.name }),
      },
      { key: 'up', label: '上移', disabled: index <= 0, onSelect: () => void moveCreator(creator, -1) },
      {
        key: 'down',
        label: '下移',
        disabled: index < 0 || index >= siblings.length - 1,
        onSelect: () => void moveCreator(creator, 1),
      },
    ]
  }

  const themeMenu = (theme: Theme): MenuItemDef[] => {
    const siblings = (themesByCreator.get(theme.creatorId) ?? []).slice().sort(themeSort)
    const index = siblings.findIndex((item) => item.id === theme.id)
    return [
      { key: 'rename', label: '重命名…', onSelect: () => setDialog({ kind: 'renameTheme', themeId: theme.id, currentName: theme.name }) },
      { key: 'up', label: '上移', disabled: index <= 0, onSelect: () => void moveTheme(theme, -1) },
      { key: 'down', label: '下移', disabled: index < 0 || index >= siblings.length - 1, onSelect: () => void moveTheme(theme, 1) },
      {
        key: 'delete',
        label: '删除主题…',
        danger: true,
        separatorBefore: true,
        onSelect: () => setDialog({ kind: 'deleteTheme', theme }),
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
    const requestScope = toSearchScope(scope)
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
          `已创建并关联 DSH 对话「${res.title}」，但当前界面无法自动打开，请在 DSH 对话列表中找到它（会话 ${res.sessionId}）。`,
        )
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
    setTreeOpen(false)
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

  // ---- empty state ----
  const emptyKind: EmptyKind | null = classifyEmpty({
    totalEntries: allEntries.length,
    scopedCount: scoped.length,
    visibleCount: filtered.length,
    query,
    filterCount,
  })

  const renderEmpty = (kind: EmptyKind): React.ReactElement => {
    if (kind === 'library') {
      return (
        <EmptyState
          title="把收藏变成能读、能搜、能用的资料库"
          desc="粘贴一条抖音分享链接：收藏看板会保存链接、生成文字稿与主题建议，还能搜索、记笔记、归类，或让 DSH 用它分析。"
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
        scope.kind === 'unsorted'
          ? '没有待整理的收藏——每条收藏都已经有了主题。'
          : scope.kind === 'theme'
            ? '这个主题下还没有收藏。可以在卡片或详情里用「改主题」把收藏移进来。'
            : scope.kind === 'creator'
              ? '这位博主还没有收藏，或者内容都在其他分类里。'
              : '这个分类下还没有收藏。'
      return (
        <EmptyState
          title="这个分类没有内容"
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
          desc={`当前有 ${filterCount} 个筛选条件，这个分类里没有同时满足它们的收藏（分类内共 ${scoped.length} 条）。筛选在切换分类时会保留。`}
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
    const scopeText = effectiveAll ? '全部收藏' : `「${nodeName}」`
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
            {scope.kind !== 'all' && !effectiveAll ? (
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
          desc={`已在${scopeText}中搜索标题、博主、主题、文字稿、笔记与已采集的热门评论。${filterCount > 0 ? `当前还启用了 ${filterCount} 个筛选条件，可能排除了部分结果。` : ''}`}
          action={
            <>
              <button type="button" className="mcb-btn mcb-btn-primary" onClick={clearSearch}>
                清除搜索
              </button>
              {scope.kind !== 'all' && !effectiveAll ? (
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
                      summary.themeId ? (themeById.get(summary.themeId)?.name ?? '未知主题') : '待整理',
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
      case 'theme':
        return '主题'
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
  const headerCount = filterCount > 0 ? filtered.length : scopeCount(scope, snapshot.counts) || scoped.length
  const selectedCreatorId =
    scope.kind === 'creator'
      ? scope.creatorId
      : scope.kind === 'theme'
        ? (scope.creatorId ?? (scope.themeId ? themeById.get(scope.themeId)?.creatorId : undefined))
        : undefined
  const selectedCreator = selectedCreatorId ? creatorById.get(selectedCreatorId) : undefined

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
        <button
          type="button"
          className="mcb-iconbtn mcb-tree-toggle"
          aria-label="打开分类树"
          title="打开分类树"
          onClick={() => setTreeOpen((value) => !value)}
        >
          <IconMenu />
        </button>
        <h1 className="mcb-title">收藏看板</h1>
        <div className="mcb-searchwrap">
          <div className="mcb-searchbox">
            <span className="mcb-search-icon">
              <IconSearch size={15} />
            </span>
            <input
              ref={searchRef}
              className="mcb-search"
              type="search"
              value={searchInput}
              placeholder="搜索标题、文字稿、笔记、评论…（⌘K / Ctrl+K）"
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
            ) : null}
          </div>
          <div className="mcb-search-scope">
            {query !== '' || searchInput.trim() !== '' ? (
              effectiveAll ? (
                <span>正在搜索全部收藏</span>
              ) : (
                <span>在「{nodeName}」中搜索</span>
              )
            ) : (
              <span>搜索标题、博主、主题、文字稿、笔记与已采集的评论</span>
            )}
            {scope.kind !== 'all' ? (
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
            className="mcb-btn"
            onClick={() => setTasksOpen(true)}
            title="查看任务与失败恢复"
            aria-label={`任务 ${taskCount}`}
          >
            <IconTasks size={14} /> 任务 {taskCount}
          </button>
          <button type="button" className="mcb-btn" onClick={() => void askCollection()} disabled={askBusy} title="针对当前分类范围打开一段 DSH 原生对话">
            {askBusy ? '正在打开…' : '问这份收藏'}
          </button>
          <button type="button" className="mcb-btn" onClick={() => openSettings('collection')}>
            设置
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

      <div className="mcb-main" data-detail={selectedId ? 'open' : 'closed'}>
        <aside className="mcb-tree" data-open={treeOpen ? 'true' : 'false'} aria-label="资料库分类">
          <div
            className="mcb-tree-row"
            role="treeitem"
            aria-selected={sameScope(scope, { kind: 'all' })}
            aria-level={1}
            tabIndex={0}
            data-depth={0}
            data-selected={sameScope(scope, { kind: 'all' }) ? 'true' : undefined}
            data-node="all"
            onClick={() => selectScope({ kind: 'all' })}
            onKeyDown={(event) => {
              if (event.target !== event.currentTarget) return
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                selectScope({ kind: 'all' })
              }
            }}
          >
            <span className="mcb-tree-name">全部收藏</span>
            <span className="mcb-tree-count">{snapshot.counts?.all ?? allEntries.length}</span>
          </div>
          <div
            className="mcb-tree-row"
            role="treeitem"
            aria-selected={sameScope(scope, { kind: 'unsorted' })}
            aria-level={1}
            tabIndex={0}
            data-depth={0}
            data-selected={sameScope(scope, { kind: 'unsorted' }) ? 'true' : undefined}
            data-node="unsorted"
            onClick={() => selectScope({ kind: 'unsorted' })}
            onKeyDown={(event) => {
              if (event.target !== event.currentTarget) return
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                selectScope({ kind: 'unsorted' })
              }
            }}
          >
            <span className="mcb-tree-name">待整理</span>
            <span className="mcb-tree-count">{snapshot.counts?.unsorted ?? 0}</span>
          </div>

          {channels.length === 0 ? (
            <div className="mcb-tree-empty">还没有渠道内容。添加第一条收藏后，渠道、博主与主题会出现在这里。</div>
          ) : null}

          <div role="tree" aria-label="渠道、博主与主题">
            {channels.map((channel) => {
              const channelKey = 'channel:' + channel.platform
              const channelCollapsed = collapsed[channelKey] === true
              const channelScope: CollectionScope = { kind: 'channel', platform: channel.platform }
              return (
                <React.Fragment key={channel.platform}>
                  <div
                    className="mcb-tree-row"
                    role="treeitem"
                    aria-expanded={!channelCollapsed}
                    aria-selected={sameScope(scope, channelScope)}
                    aria-level={1}
                    tabIndex={0}
                    data-depth={0}
                    data-selected={sameScope(scope, channelScope) ? 'true' : undefined}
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
                        const creatorThemes = themesByCreator.get(creator.id) ?? []
                        return (
                          <React.Fragment key={creator.id}>
                            <div
                              className="mcb-tree-row"
                              role="treeitem"
                              aria-expanded={!creatorCollapsed}
                              aria-selected={sameScope(scope, creatorScope)}
                              aria-level={2}
                              tabIndex={0}
                              data-depth={1}
                              data-selected={sameScope(scope, creatorScope) ? 'true' : undefined}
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
                            {!creatorCollapsed
                              ? creatorThemes.map((theme) => {
                                  const themeScope: CollectionScope = { kind: 'theme', creatorId: creator.id, themeId: theme.id }
                                  return (
                                    <div
                                      key={theme.id}
                                      className="mcb-tree-row"
                                      role="treeitem"
                                      aria-selected={sameScope(scope, themeScope)}
                                      aria-level={3}
                                      tabIndex={0}
                                      data-depth={2}
                                      data-selected={sameScope(scope, themeScope) ? 'true' : undefined}
                                      data-node={'theme:' + theme.id}
                                      onClick={() => selectScope(themeScope)}
                                      onKeyDown={(event) => {
                                        if (event.target !== event.currentTarget) return
                                        if (event.key === 'Enter' || event.key === ' ') {
                                          event.preventDefault()
                                          selectScope(themeScope)
                                        }
                                      }}
                                    >
                                      <span className="mcb-tree-spacer" />
                                      <span className="mcb-tree-name">{theme.name}</span>
                                      <span className="mcb-tree-count">{snapshot.counts?.byTheme?.[theme.id] ?? 0}</span>
                                      <MenuTrigger
                                        label="…"
                                        menuLabel={`主题「${theme.name}」的操作`}
                                        className="mcb-iconbtn mcb-tree-more"
                                        items={themeMenu(theme)}
                                      />
                                    </div>
                                  )
                                })
                              : null}
                          </React.Fragment>
                        )
                      })
                    : null}
                </React.Fragment>
              )
            })}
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
              <div className="mcb-content-head">
                <div className="mcb-crumb">
                  <span className="mcb-crumb-name">{pathSegments.join(' › ')}</span>
                  <span className="mcb-crumb-count">
                    {headerCount} 条{filterCount > 0 ? '（已筛选）' : ''}
                  </span>
                </div>
                <div className="mcb-headactions">
                  {selectedCreatorId ? (
                    <button
                      type="button"
                      className="mcb-btn mcb-btn-sm"
                      onClick={() =>
                        setDialog({
                          kind: 'newTheme',
                          creatorId: selectedCreatorId,
                          creatorName: selectedCreator?.name ?? '这位博主',
                        })
                      }
                    >
                      <IconPlus size={13} /> 新建主题
                    </button>
                  ) : null}
                </div>
              </div>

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
                        themeName={entry.themeId ? (themeById.get(entry.themeId)?.name ?? '未知主题') : '待整理'}
                        suggestBusy={suggestBusyId === entry.id}
                        onOpen={(id) => openEntry(id)}
                        onToggleStar={(item) => void toggleStar(item)}
                        onAdopt={(item) => void adoptSuggestion(item)}
                        onRegenerate={(item) => void regenerateSuggestion(item)}
                        onChangeTheme={openChangeTheme}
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
                      themeName={entry.themeId ? (themeById.get(entry.themeId)?.name ?? '未知主题') : '待整理'}
                      suggestBusy={suggestBusyId === entry.id}
                      onOpen={(id) => openEntry(id)}
                      onToggleStar={(item) => void toggleStar(item)}
                      onAdopt={(item) => void adoptSuggestion(item)}
                      onRegenerate={(item) => void regenerateSuggestion(item)}
                      onChangeTheme={openChangeTheme}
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
              themes={themes}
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

      {dialog?.kind === 'newTheme' ? (
        <PromptDialog
          title="新建主题"
          label={`主题名称（博主：${dialog.creatorName}）`}
          placeholder="例如：商业观察"
          confirmText="新建主题"
          description="同一博主下同名主题会合并为一个；不同博主的同名主题相互独立。"
          onCancel={() => setDialog(null)}
          onSubmit={async (name) => {
            const res = await api.createTheme({ creatorId: dialog.creatorId, name })
            await refresh()
            setDialog(null)
            if (res.theme?.id) setScope({ kind: 'theme', creatorId: dialog.creatorId, themeId: res.theme.id })
            notify('ok', `已新建主题「${res.theme?.name ?? name}」`)
          }}
        />
      ) : null}

      {dialog?.kind === 'renameTheme' ? (
        <PromptDialog
          title="重命名主题"
          label="主题名称"
          initialValue={dialog.currentName}
          confirmText="保存名称"
          description="重命名立即作用于这个主题下的所有条目。"
          onCancel={() => setDialog(null)}
          onSubmit={async (name) => {
            await api.renameTheme({ id: dialog.themeId, name })
            await refresh()
            setDialog(null)
            notify('ok', '主题已重命名')
          }}
        />
      ) : null}

      {dialog?.kind === 'deleteTheme' ? (
        <DeleteThemeDialog
          theme={dialog.theme}
          count={snapshot.counts?.byTheme?.[dialog.theme.id] ?? scoped.filter((entry) => entry.themeId === dialog.theme.id).length}
          siblings={themesByCreator.get(dialog.theme.creatorId) ?? []}
          onCancel={() => setDialog(null)}
          onConfirm={async (moveTo) => {
            await api.deleteTheme({ id: dialog.theme.id, moveTo })
            await refresh()
            setScope((prev) =>
              prev.kind === 'theme' && prev.themeId === dialog.theme.id ? { kind: 'creator', creatorId: dialog.theme.creatorId } : prev,
            )
            setDialog(null)
            notify('ok', `已删除主题「${dialog.theme.name}」，收藏未被删除`)
          }}
        />
      ) : null}

      {dialog?.kind === 'changeTheme' ? (
        <ThemeChooserDialog
          entryId={dialog.entryId}
          entryTitle={dialog.title}
          creatorId={dialog.creatorId}
          creatorName={dialog.creatorName}
          currentThemeId={dialog.currentThemeId}
          themes={dialog.creatorId ? (themesByCreator.get(dialog.creatorId) ?? []) : []}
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
