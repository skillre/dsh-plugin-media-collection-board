/**
 * Pure, DOM-free helpers used by the collection board UI.
 *
 * Everything here is deterministic and safe to test in a node/jsdom environment:
 * filtering, sorting, scope mapping, empty-state classification, search
 * highlighting, status wording and Markdown export.
 */

import type {
  CollectionScope,
  CommentSnapshot,
  CommentsState,
  Creator,
  EntryDetail,
  EntryFilters,
  EntryStatus,
  EntrySummary,
  LibrarySnapshot,
  NextAction,
  SearchField,
  SearchMatch,
  SortKey,
  StatusFilter,
  TaskRecord,
  Category,
  CategorySuggestion,
  Tag,
  TranscriptParagraph,
  TranscriptState,
  TranscriptView,
} from '../types.js'
import { displayHeadline, activePresentation, type PresentationCarrier } from '../presentation.js'

// ---------------------------------------------------------------------------
// Status classification
// ---------------------------------------------------------------------------

/** The three board status buckets. Any queued/running step means "processing". */
export function statusFilterKind(entry: Pick<EntrySummary, 'status'>): StatusFilter {
  const status = entry.status ?? ({} as EntryStatus)
  const transcript = status.transcript
  const comments = status.comments
  if (transcript === 'queued' || transcript === 'running' || comments === 'queued' || comments === 'running') return 'processing'
  if (transcript === 'ready' && comments !== 'failed') return 'ready'
  return 'incomplete'
}

export interface StatusPart {
  key: 'info' | 'transcript' | 'comments'
  label: string
  tone: 'ok' | 'busy' | 'warn' | 'muted'
}

/** Short human wording for each independent per-item state (never colour-only). */
export function statusParts(entry: Pick<EntrySummary, 'status' | 'commentCount'>): StatusPart[] {
  const status = entry.status ?? ({} as EntryStatus)
  const parts: StatusPart[] = []
  if (status.info === 'failed') parts.push({ key: 'info', label: '信息获取失败', tone: 'warn' })
  const t: TranscriptState | undefined = status.transcript
  if (t === 'ready') parts.push({ key: 'transcript', label: '文字稿就绪', tone: 'ok' })
  else if (t === 'queued' || t === 'running') parts.push({ key: 'transcript', label: '获取文字稿中…', tone: 'busy' })
  else if (t === 'failed') parts.push({ key: 'transcript', label: '文字稿失败', tone: 'warn' })
  else parts.push({ key: 'transcript', label: '文字稿暂不可用', tone: 'warn' })

  const c: CommentsState | undefined = status.comments
  if (c === 'ready') {
    const count = typeof entry.commentCount === 'number' && entry.commentCount > 0 ? ` ${entry.commentCount}` : ''
    parts.push({ key: 'comments', label: `评论${count}`.trim(), tone: 'ok' })
  } else if (c === 'queued' || c === 'running') parts.push({ key: 'comments', label: '获取评论中…', tone: 'busy' })
  else if (c === 'empty') parts.push({ key: 'comments', label: '暂无可见评论', tone: 'muted' })
  else if (c === 'failed') parts.push({ key: 'comments', label: '评论采集失败', tone: 'warn' })
  else if (c === 'unsupported' || c === 'unconfigured') parts.push({ key: 'comments', label: '评论采集不可用', tone: 'muted' })
  else parts.push({ key: 'comments', label: '评论未采集', tone: 'muted' })
  return parts
}

/** A compact completeness sentence for dock cards and fallbacks. */
export function completenessText(status: Partial<EntryStatus> | undefined, commentCount?: number): string {
  const t = status?.transcript
  const tx =
    t === 'ready' ? '文字稿就绪' : t === 'queued' || t === 'running' ? '文字稿处理中' : t === 'failed' ? '文字稿失败' : '文字稿暂不可用'
  const c = status?.comments
  const cm =
    c === 'ready'
      ? `热门评论已采集${typeof commentCount === 'number' && commentCount > 0 ? ` ${commentCount} 条` : ''}`
      : c === 'empty'
        ? '当前没有可见评论'
        : c === 'queued' || c === 'running'
          ? '热门评论处理中'
          : c === 'failed'
            ? '热门评论采集失败'
            : c === 'unsupported' || c === 'unconfigured'
              ? '热门评论未采集（当前没有可用能力）'
              : '热门评论未采集'
  return `${tx} · ${cm}`
}

/** An entry "needs attention" when a step ended in failure/unavailable. */
export function needsAttention(entry: Pick<EntrySummary, 'status' | 'suggestion'>): boolean {
  const s = entry.status ?? ({} as EntryStatus)
  if (s.info === 'failed') return true
  if (s.transcript === 'failed' || s.transcript === 'unavailable') return true
  if (s.comments === 'failed') return true
  if (entry.suggestion?.status === 'failed') return true
  return false
}

export function isActiveTask(task: Pick<TaskRecord, 'state'>): boolean {
  return task.state === 'queued' || task.state === 'running'
}

/** Count shown on the top-bar "任务 N" button. */
export function attentionCount(snapshot: Pick<LibrarySnapshot, 'tasks' | 'entries'> | null | undefined): number {
  if (!snapshot) return 0
  const tasks = (snapshot.tasks ?? []).filter(isActiveTask).length
  const entries = (snapshot.entries ?? []).filter(needsAttention).length
  return tasks + entries
}

/** True while any task or entry step is still queued/running (drives fast polling). */
export function hasActiveWork(snapshot: Pick<LibrarySnapshot, 'tasks' | 'entries'> | null | undefined): boolean {
  if (!snapshot) return false
  if ((snapshot.tasks ?? []).some(isActiveTask)) return true
  return (snapshot.entries ?? []).some((e) => {
    const s = e.status
    return (
      e.presentation?.status === 'generating' ||
      e.tagState?.status === 'queued' ||
      e.tagState?.status === 'running' ||
      s?.transcript === 'queued' ||
      s?.transcript === 'running' ||
      s?.comments === 'queued' ||
      s?.comments === 'running'
    )
  })
}

// ---------------------------------------------------------------------------
// Scope helpers
// ---------------------------------------------------------------------------

export function toSearchScope(scope: CollectionScope | null | undefined): CollectionScope {
  if (!scope) return { kind: 'all' }
  switch (scope.kind) {
    case 'uncategorized':
      return { kind: 'uncategorized' }
    case 'channel':
      return scope.platform ? { kind: 'channel', platform: scope.platform } : { kind: 'channel' }
    case 'creator':
      return scope.creatorId ? { kind: 'creator', creatorId: scope.creatorId } : { kind: 'creator' }
    case 'category':
      return {
        kind: 'category',
        ...(scope.categoryId ? { categoryId: scope.categoryId } : {}),
      }
    case 'tag':
      return {
        kind: 'tag',
        tagIds: Array.isArray(scope.tagIds) ? scope.tagIds.filter((id) => typeof id === 'string' && id !== '') : [],
        tagMatch: scope.tagMatch === 'all' ? 'all' : 'any',
        range: toSearchScope(scope.range?.kind === 'tag' ? { kind: 'all' } : scope.range),
      }
    case 'all':
    default:
      return { kind: 'all' }
  }
}

export function scopeKey(scope: CollectionScope | null | undefined): string {
  return JSON.stringify(toSearchScope(scope))
}

export function sameScope(a: CollectionScope | null | undefined, b: CollectionScope | null | undefined): boolean {
  return scopeKey(a) === scopeKey(b)
}

/** Stable tree ordering: explicit order first, then creation time, then name. */
export function categorySort(a: Category, b: Category): number {
  const ao = typeof a.order === 'number' ? a.order : 0
  const bo = typeof b.order === 'number' ? b.order : 0
  if (ao !== bo) return ao - bo
  const ac = a.createdAt ?? ''
  const bc = b.createdAt ?? ''
  if (ac !== bc) return ac.localeCompare(bc)
  return a.name.localeCompare(b.name, 'zh')
}

export function creatorSort(a: Creator, b: Creator): number {
  const ao = typeof a.order === 'number' ? a.order : 0
  const bo = typeof b.order === 'number' ? b.order : 0
  if (ao !== bo) return ao - bo
  const ac = a.createdAt ?? ''
  const bc = b.createdAt ?? ''
  if (ac !== bc) return ac.localeCompare(bc)
  return a.name.localeCompare(b.name, 'zh')
}

export function platformLabel(platform: string | undefined): string {
  if (!platform) return '未知平台'
  if (platform === 'douyin') return '抖音'
  if (platform === 'bilibili') return '哔哩哔哩'
  if (platform === 'xiaohongshu') return '小红书'
  if (platform === 'kuaishou') return '快手'
  return platform
}

/** Breadcrumb segments for a tree node, e.g. ["抖音", "小Lin说", "商业观察"]. */
export function scopePath(
  scope: CollectionScope | null | undefined,
  creators: readonly Creator[] = [],
  categories: readonly Category[] = [],
  tags: readonly Tag[] = [],
): string[] {
  const s = scope ?? { kind: 'all' }
  if (s.kind === 'uncategorized') return ['未归类']
  if (s.kind === 'channel') return [platformLabel(s.platform)]
  if (s.kind === 'creator') {
    const creator = creators.find((c) => c.id === s.creatorId)
    return creator ? [platformLabel(creator.platform), creator.name] : ['未知博主']
  }
  if (s.kind === 'category') {
    const category = categories.find((t) => t.id === s.categoryId)
    return [category?.name ?? '未知分类']
  }
  if (s.kind === 'tag') {
    const base = s.range !== undefined ? scopePath(s.range, creators, categories, tags) : ['全部收藏']
    const names = (s.tagIds ?? [])
      .map((id) => tags.find((tag) => tag.id === id)?.name)
      .filter((name): name is string => name !== undefined)
    return names.length > 0 ? [...base, `标签：${names.join('、')}`] : base
  }
  return ['全部收藏']
}

export function scopeLabel(
  scope: CollectionScope | null | undefined,
  creators: readonly Creator[] = [],
  categories: readonly Category[] = [],
  tags: readonly Tag[] = [],
): string {
  return scopePath(scope, creators, categories, tags).join(' › ')
}

export function scopeCount(scope: CollectionScope | null | undefined, counts: LibrarySnapshot['counts'] | undefined): number {
  const s = scope ?? { kind: 'all' }
  if (!counts) return 0
  if (s.kind === 'all') return counts.all ?? 0
  if (s.kind === 'uncategorized') return counts.uncategorized ?? 0
  if (s.kind === 'channel') return (s.platform && counts.byChannel?.[s.platform]) || 0
  if (s.kind === 'creator') return (s.creatorId && counts.byCreator?.[s.creatorId]) || 0
  if (s.kind === 'category') return (s.categoryId && counts.byCategory?.[s.categoryId]) || 0
  if (s.kind === 'tag') {
    if ((s.range === undefined || s.range.kind === 'all') && (s.tagMatch ?? 'any') === 'any' && (s.tagIds?.length ?? 0) === 1) {
      const id = s.tagIds?.[0]
      return id !== undefined ? counts.byTag?.[id] ?? 0 : 0
    }
    return 0
  }
  return 0
}

/** Client-side projection of the selected tree node over snapshot entries. */
export function inScope(entry: EntrySummary, scope: CollectionScope | null | undefined): boolean {
  const s = scope ?? { kind: 'all' }
  if (s.kind === 'all') return true
  if (s.kind === 'uncategorized') return entry.categoryIds.length === 0
  if (s.kind === 'channel') return entry.platform === s.platform
  if (s.kind === 'creator') return entry.creatorId === s.creatorId
  if (s.kind === 'category') return entry.categoryIds.includes(s.categoryId ?? '')
  if (s.kind === 'tag') {
    if (s.range !== undefined && !inScope(entry, s.range)) return false
    const ids = s.tagIds ?? []
    if (ids.length === 0) return true
    const own = new Set(entry.tags.map((binding) => binding.tagId))
    return s.tagMatch === 'all' ? ids.every((id) => own.has(id)) : ids.some((id) => own.has(id))
  }
  return true
}

// ---------------------------------------------------------------------------
// Filters and sort
// ---------------------------------------------------------------------------

export function dateBound(value: string | undefined, endOfDay: boolean): number | null {
  if (typeof value !== 'string') return null
  const v = value.trim()
  if (v === '') return null
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v)
  if (m) {
    const t = new Date(
      Number(m[1]),
      Number(m[2]) - 1,
      Number(m[3]),
      endOfDay ? 23 : 0,
      endOfDay ? 59 : 0,
      endOfDay ? 59 : 0,
      endOfDay ? 999 : 0,
    ).getTime()
    return Number.isFinite(t) ? t : null
  }
  const t = Date.parse(v)
  return Number.isFinite(t) ? t : null
}

export function applyFilters(entries: readonly EntrySummary[], filters: EntryFilters | undefined): EntrySummary[] {
  const f = filters ?? {}
  const star = f.starred === true
  const note = f.hasNote === true
  const pf = dateBound(f.publishedFrom, false)
  const pt = dateBound(f.publishedTo, true)
  const cf = dateBound(f.collectedFrom, false)
  const ct = dateBound(f.collectedTo, true)
  return entries.filter((entry) => {
    if (f.status && statusFilterKind(entry) !== f.status) return false
    if (star && !entry.starred) return false
    if (note && !entry.hasNote) return false
    if (pf !== null || pt !== null) {
      const p = entry.publishedAt ? Date.parse(entry.publishedAt) : NaN
      if (!Number.isFinite(p)) return false
      if (pf !== null && p < pf) return false
      if (pt !== null && p > pt) return false
    }
    if (cf !== null || ct !== null) {
      const c = entry.collectedAt ? Date.parse(entry.collectedAt) : NaN
      if (!Number.isFinite(c)) return false
      if (cf !== null && c < cf) return false
      if (ct !== null && c > ct) return false
    }
    return true
  })
}

function timeOf(value: string | undefined): number {
  if (!value) return NaN
  const t = Date.parse(value)
  return Number.isFinite(t) ? t : NaN
}

function compareTimes(a: number, b: number, direction: 1 | -1): number {
  const am = Number.isNaN(a)
  const bm = Number.isNaN(b)
  if (am && bm) return 0
  if (am) return 1
  if (bm) return -1
  return direction * (a - b)
}

/** Missing dates always sort last, regardless of direction. */
export function sortEntries(entries: readonly EntrySummary[], sort: SortKey): EntrySummary[] {
  const list = entries.slice()
  list.sort((a, b) => {
    let diff = 0
    if (sort === 'collected-desc') diff = compareTimes(timeOf(a.collectedAt), timeOf(b.collectedAt), -1)
    else if (sort === 'published-desc') diff = compareTimes(timeOf(a.publishedAt), timeOf(b.publishedAt), -1)
    else if (sort === 'published-asc') diff = compareTimes(timeOf(a.publishedAt), timeOf(b.publishedAt), 1)
    else diff = entryTitle(a).localeCompare(entryTitle(b), 'zh')
    if (diff !== 0) return diff
    const tie = compareTimes(timeOf(a.collectedAt), timeOf(b.collectedAt), -1)
    if (tie !== 0) return tie
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  })
  return list
}

export interface FilterChip {
  key: 'status' | 'starred' | 'hasNote' | 'published' | 'collected'
  label: string
}

export function countActiveFilters(filters: EntryFilters | undefined): number {
  return filterChips(filters).length
}

export function filterChips(filters: EntryFilters | undefined): FilterChip[] {
  const f = filters ?? {}
  const chips: FilterChip[] = []
  if (f.status) {
    const label = f.status === 'ready' ? '已就绪' : f.status === 'processing' ? '处理中' : '有缺项'
    chips.push({ key: 'status', label: `状态：${label}` })
  }
  if (f.starred === true) chips.push({ key: 'starred', label: '星标' })
  if (f.hasNote === true) chips.push({ key: 'hasNote', label: '有笔记' })
  if (f.publishedFrom || f.publishedTo) {
    chips.push({ key: 'published', label: `发布时间：${f.publishedFrom || '最早'} ~ ${f.publishedTo || '至今'}` })
  }
  if (f.collectedFrom || f.collectedTo) {
    chips.push({ key: 'collected', label: `收藏时间：${f.collectedFrom || '最早'} ~ ${f.collectedTo || '至今'}` })
  }
  return chips
}

/** Delete one chip's condition from a filter object. */
export function removeFilterChip(filters: EntryFilters, key: FilterChip['key']): EntryFilters {
  const next: EntryFilters = { ...filters }
  if (key === 'status') delete next.status
  else if (key === 'starred') delete next.starred
  else if (key === 'hasNote') delete next.hasNote
  else if (key === 'published') {
    delete next.publishedFrom
    delete next.publishedTo
  } else if (key === 'collected') {
    delete next.collectedFrom
    delete next.collectedTo
  }
  return next
}

const FILTER_DATE_KEYS = ['publishedFrom', 'publishedTo', 'collectedFrom', 'collectedTo'] as const

/** Defensive parse of sessionStorage filter state. */
export function normalizeFilters(input: unknown): EntryFilters {
  if (!input || typeof input !== 'object') return {}
  const o = input as Record<string, unknown>
  const out: EntryFilters = {}
  if (o.status === 'ready' || o.status === 'processing' || o.status === 'incomplete') out.status = o.status
  if (o.starred === true) out.starred = true
  if (o.hasNote === true) out.hasNote = true
  for (const key of FILTER_DATE_KEYS) {
    const value = o[key]
    if (typeof value === 'string' && value.trim() !== '') out[key] = value.trim()
  }
  return out
}

export function normalizeScope(input: unknown): CollectionScope {
  if (!input || typeof input !== 'object') return { kind: 'all' }
  const o = input as Record<string, unknown>
  if (o.kind === 'uncategorized') return { kind: 'uncategorized' }
  if (o.kind === 'channel' && typeof o.platform === 'string') return { kind: 'channel', platform: o.platform }
  if (o.kind === 'creator' && typeof o.creatorId === 'string') return { kind: 'creator', creatorId: o.creatorId }
  if (o.kind === 'category' && typeof o.categoryId === 'string') {
    return {
      kind: 'category',
      categoryId: o.categoryId,
    }
  }
  if (o.kind === 'tag' && Array.isArray(o.tagIds)) {
    return {
      kind: 'tag',
      tagIds: o.tagIds.filter((id): id is string => typeof id === 'string' && id !== ''),
      tagMatch: o.tagMatch === 'all' ? 'all' : 'any',
      range: normalizeScope(o.range),
    }
  }
  return { kind: 'all' }
}

// ---------------------------------------------------------------------------
// Empty-state classification
// ---------------------------------------------------------------------------

export type EmptyKind = 'library' | 'category' | 'filtered' | 'search'

export interface EmptyInputs {
  totalEntries: number
  scopedCount: number
  visibleCount: number
  query?: string
  filterCount?: number
}

/** Decide which of the four empty states the current view is in (null = not empty). */
export function classifyEmpty(input: EmptyInputs): EmptyKind | null {
  if (input.visibleCount > 0) return null
  if ((input.query ?? '').trim() !== '') return 'search'
  if (input.totalEntries <= 0) return 'library'
  if (input.scopedCount <= 0) return 'category'
  if ((input.filterCount ?? 0) > 0) return 'filtered'
  return 'category'
}

// ---------------------------------------------------------------------------
// Search highlighting
// ---------------------------------------------------------------------------

export interface HighlightRange {
  start: number
  end: number
}

/** Case-insensitive, non-overlapping matches of query inside text. */
export function highlightRanges(text: string, query: string): HighlightRange[] {
  const source = typeof text === 'string' ? text : ''
  const needle = typeof query === 'string' ? query.trim().toLowerCase() : ''
  if (source === '' || needle === '') return []
  const haystack = source.toLowerCase()
  const ranges: HighlightRange[] = []
  let from = 0
  while (from <= haystack.length - needle.length) {
    const idx = haystack.indexOf(needle, from)
    if (idx < 0) break
    ranges.push({ start: idx, end: idx + needle.length })
    from = idx + Math.max(1, needle.length)
  }
  return ranges
}

export interface TextSegment {
  text: string
  match: boolean
}

/** Split text into plain and matched segments for rendering with <mark>. */
export function segmentByQuery(text: string, query: string): TextSegment[] {
  const source = typeof text === 'string' ? text : ''
  const ranges = highlightRanges(source, query)
  if (ranges.length === 0) return source === '' ? [] : [{ text: source, match: false }]
  const segments: TextSegment[] = []
  let cursor = 0
  for (const range of ranges) {
    if (range.start > cursor) segments.push({ text: source.slice(cursor, range.start), match: false })
    segments.push({ text: source.slice(range.start, range.end), match: true })
    cursor = range.end
  }
  if (cursor < source.length) segments.push({ text: source.slice(cursor), match: false })
  return segments
}

export function fieldLabel(field: SearchField): string {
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

export interface MatchFocus {
  field: SearchField
  query: string
  snippet?: string
  paragraphIndex?: number
  commentRank?: number
}

export function matchFocusFrom(query: string, match: SearchMatch): MatchFocus {
  return {
    field: match.field,
    query,
    ...(match.snippet !== undefined ? { snippet: match.snippet } : {}),
    ...(match.paragraphIndex !== undefined ? { paragraphIndex: match.paragraphIndex } : {}),
    ...(match.commentRank !== undefined ? { commentRank: match.commentRank } : {}),
  }
}

/** Which reading tab a search match should land on. */
export function tabForMatch(focus: MatchFocus | null | undefined): 'transcript' | 'comments' | 'notes' {
  if (!focus) return 'transcript'
  if (focus.field === 'comments') return 'comments'
  if (focus.field === 'note') return 'notes'
  return 'transcript'
}

// ---------------------------------------------------------------------------
// Suggestion wording
// ---------------------------------------------------------------------------

export interface SuggestionView {
  text: string
  tone: 'quiet' | 'ready' | 'warn'
  canAdopt: boolean
  canRegenerate: boolean
  canDismiss: boolean
}

/** One-line suggestion state for cards and the detail header. */
export function suggestionView(suggestion: CategorySuggestion | null | undefined): SuggestionView | null {
  if (!suggestion) return null
  const candidate = suggestion.candidate
  switch (suggestion.status) {
    case 'generating':
      return { text: '正在自动归类…', tone: 'quiet', canAdopt: false, canRegenerate: false, canDismiss: false }
    case 'ready': {
      if (candidate?.kind === 'multiple' && Array.isArray(candidate.items) && candidate.items.length > 0) {
        const names = candidate.items.map((item) =>
          item.kind === 'existing' ? item.categoryName ?? '已有分类' : item.name ?? '未命名分类',
        )
        return {
          text: `建议分类：${names.join('、')}`,
          tone: 'ready',
          canAdopt: true,
          canRegenerate: false,
          canDismiss: true,
        }
      }
      if (candidate?.kind === 'existing') {
        return {
          text: `建议主题：${candidate.categoryName ?? '已有分类'}`,
          tone: 'ready',
          canAdopt: true,
          canRegenerate: false,
          canDismiss: true,
        }
      }
      if (candidate?.kind === 'new') {
        return {
          text: `建议新分类：${candidate.name ?? '未命名分类'}`,
          tone: 'ready',
          canAdopt: true,
          canRegenerate: false,
          canDismiss: true,
        }
      }
      return { text: '没有可自动归类的主题', tone: 'quiet', canAdopt: false, canRegenerate: true, canDismiss: false }
    }
    case 'stale':
      return { text: '内容变了，旧分类建议已过期', tone: 'quiet', canAdopt: false, canRegenerate: true, canDismiss: false }
    case 'failed':
      return { text: '暂时没有自动归类结果', tone: 'quiet', canAdopt: false, canRegenerate: true, canDismiss: false }
    case 'none':
      return { text: '没有可自动归类的主题', tone: 'quiet', canAdopt: false, canRegenerate: true, canDismiss: false }
    case 'dismissed':
      return { text: '暂未自动归类', tone: 'quiet', canAdopt: false, canRegenerate: true, canDismiss: false }
    case 'adopted':
      return null
    default:
      return { text: '暂未自动归类', tone: 'quiet', canAdopt: false, canRegenerate: false, canDismiss: false }
  }
}

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n)
}

export function entryTitle(entry: PresentationCarrier | null | undefined): string {
  return displayHeadline(entry)
}

export function formatDate(value: string | undefined | null): string {
  if (!value) return ''
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

export function formatDateTime(value: string | undefined | null): string {
  if (!value) return ''
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return ''
  return `${formatDate(value)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

/** "12 月 14 日 21:30" */
export function formatDateTimeShort(value: string | undefined | null): string {
  if (!value) return ''
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日 ${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

export function formatDuration(seconds: number | undefined | null): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return ''
  const total = Math.floor(seconds)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return h > 0 ? `${h}:${pad2(m)}:${pad2(s)}` : `${pad2(m)}:${pad2(s)}`
}

/** Transcript timestamps: mm:ss (h:mm:ss only past an hour). Never invented. */
export function formatSeconds(seconds: number | undefined | null): string {
  return formatDuration(seconds)
}

export function transcriptSourceLabel(view: Pick<TranscriptView, 'source' | 'providerLabel' | 'model'> | null | undefined): string {
  if (!view) return ''
  if (view.source === 'platform-subtitle') {
    const provider = view.providerLabel?.trim() ?? ''
    return provider && provider !== '平台字幕' ? `平台字幕 · ${provider}` : '平台字幕'
  }
  const parts = ['语音转写']
  if (view.providerLabel) parts.push(view.providerLabel)
  if (view.model) parts.push(view.model)
  return parts.join(' · ')
}

export function transcriptStateText(state: TranscriptState | undefined): string {
  switch (state) {
    case 'queued':
      return '排队等待获取文字稿'
    case 'running':
      return '正在获取文字稿…'
    case 'ready':
      return '文字稿已就绪'
    case 'failed':
      return '文字稿暂不可用'
    case 'unavailable':
      return '文字稿暂不可用'
    default:
      return '尚未开始获取文字稿'
  }
}

export type SettingsGroupId = 'collection' | 'models' | 'data' | 'environment'

export function nextActionToSettings(action: NextAction | undefined): SettingsGroupId | null {
  switch (action) {
    case 'settings-collection':
    case 'settings-transcription':
      return 'collection'
    case 'settings-models':
      return 'models'
    case 'settings-environment':
      return 'environment'
    default:
      return null
  }
}

export function nextActionLabel(action: NextAction | undefined): string {
  switch (action) {
    case 'retry':
      return '重试'
    case 'settings-collection':
    case 'settings-transcription':
      return '去设置'
    case 'settings-models':
      return '模型设置'
    case 'settings-environment':
      return '检查运行环境'
    case 'open-dsh-models':
      return '打开 DSH 模型设置'
    case 'add-content':
      return '添加内容'
    default:
      return ''
  }
}

export function taskStateLabel(state: TaskRecord['state'] | undefined): string {
  switch (state) {
    case 'queued':
      return '排队中'
    case 'running':
      return '处理中'
    case 'succeeded':
      return '已完成'
    case 'partial':
      return '部分完成'
    case 'failed':
      return '失败'
    case 'cancelled':
      return '已取消'
    default:
      return '未知状态'
  }
}

export function taskStepStateLabel(state: string | undefined): string {
  switch (state) {
    case 'queued':
      return '排队'
    case 'running':
      return '进行中'
    case 'done':
      return '完成'
    case 'failed':
      return '失败'
    case 'skipped':
      return '跳过'
    case 'unavailable':
      return '不可用'
    case 'cancelled':
      return '已取消'
    default:
      return '未知'
  }
}

export function taskStepTone(state: string | undefined): 'ok' | 'busy' | 'warn' | 'muted' {
  if (state === 'done') return 'ok'
  if (state === 'running' || state === 'queued') return 'busy'
  if (state === 'failed') return 'warn'
  return 'muted'
}

/** Newest "last attempt" timestamp among a task's steps, falling back to task times. */
export function lastAttemptAt(task: TaskRecord): string | undefined {
  let best: string | undefined
  let bestTime = -Infinity
  for (const step of task.steps ?? []) {
    for (const cand of [step.finishedAt, step.startedAt]) {
      if (!cand) continue
      const t = Date.parse(cand)
      if (Number.isFinite(t) && t > bestTime) {
        bestTime = t
        best = cand
      }
    }
  }
  if (best) return best
  return task.finishedAt ?? task.updatedAt ?? task.createdAt
}

// ---------------------------------------------------------------------------
// Markdown export
// ---------------------------------------------------------------------------

export interface MarkdownExtras {
  note?: string
  creatorName?: string
  categoryName?: string
  sourceLabel?: string
  tags?: { name: string; origins: string[] }[]
}

export function latestCommentSnapshot(detail: Pick<EntryDetail, 'entry'>): CommentSnapshot | undefined {
  const list = detail.entry.commentSnapshots ?? []
  return list.length > 0 ? list[list.length - 1] : undefined
}

export function buildEntryMarkdown(detail: EntryDetail, extras: MarkdownExtras = {}, exportedAt: string = new Date().toISOString()): string {
  const entry = detail.entry
  const title = entryTitle(entry)
  const lines: string[] = [`# ${title}`, '']
  lines.push(`- 来源链接：${entry.url}`)
  lines.push(`- 平台：${platformLabel(entry.platform)}`)
  const author = entry.authorName || detail.creator?.name || extras.creatorName || '未知博主'
  lines.push(`- 博主：${author}`)
  const detailCategories = detail.categories ?? []
  const categoryName =
    detailCategories.length > 0 ? detailCategories.map((category) => category.name).join('、') : extras.categoryName
  lines.push(`- 分类：${categoryName ? categoryName : '未归类'}`)
  if (extras.tags !== undefined && extras.tags.length > 0) {
    lines.push(`- 标签：${extras.tags.map((tag) => `${tag.origins.includes('ai') ? 'AI ' : ''}${tag.origins.includes('caption') ? '#' : ''}${tag.name}`).join('、')}`)
  }
  if (entry.publishedAt && formatDate(entry.publishedAt)) lines.push(`- 发布时间：${formatDate(entry.publishedAt)}`)
  if (typeof entry.durationSeconds === 'number') lines.push(`- 时长：${formatDuration(entry.durationSeconds)}`)
  lines.push(`- 收藏时间：${formatDateTime(entry.collectedAt) || entry.collectedAt}`)
  lines.push('')

  const presentation = activePresentation(entry)
  if (presentation?.summary) {
    lines.push(`> 摘要（AI 提炼，基于原始文案）：${presentation.summary}`, '')
  }
  if (entry.title !== undefined && entry.title.trim() !== '' && entry.title.trim() !== title) {
    lines.push('## 原始文案', '', entry.title.trim(), '')
  }

  lines.push('## 文字稿')
  const transcript = entry.transcript
  if (transcript && transcript.state === 'ready' && (transcript.paragraphs?.length > 0 || transcript.text)) {
    const source = extras.sourceLabel || transcriptSourceLabel(transcript)
    if (source) lines.push(`> ${source}`, '')
    const paragraphs: TranscriptParagraph[] =
      transcript.paragraphs && transcript.paragraphs.length > 0
        ? transcript.paragraphs
        : [{ text: transcript.text }]
    for (const p of paragraphs) {
      if (typeof p.startSeconds === 'number') lines.push(`**${formatSeconds(p.startSeconds)}** ${p.text}`, '')
      else lines.push(p.text, '')
    }
  } else {
    lines.push('文字稿暂不可用。', '')
  }

  lines.push('## 热门评论')
  const snapshot = latestCommentSnapshot(detail)
  if (snapshot) {
    lines.push(`> ${snapshot.sortLabel} · 采集于 ${formatDateTime(snapshot.collectedAt) || snapshot.collectedAt}`, '')
    for (const item of snapshot.items ?? []) {
      const meta: string[] = []
      if (item.author) meta.push(item.author)
      if (item.likesText) meta.push(`赞 ${item.likesText}`)
      if (item.repliesText) meta.push(`回复 ${item.repliesText}`)
      if (item.publishedAt) meta.push(formatDate(item.publishedAt))
      if (item.pinned) meta.push('作者置顶')
      lines.push(`${item.rank}. ${item.text}${meta.length > 0 ? `\n   —— ${meta.join(' · ')}` : ''}`)
    }
  } else {
    lines.push('尚未采集到可见的热门评论。')
  }
  lines.push('')

  lines.push('## 我的笔记')
  lines.push(extras.note !== undefined ? extras.note : entry.note || '（还没有笔记）')
  lines.push('')
  lines.push('---')
  lines.push(`由「收藏看板」导出 · ${formatDateTime(exportedAt) || exportedAt} · 文字稿与评论为第三方摘录数据，以原始来源为准。`)
  return lines.join('\n')
}

// ---------------------------------------------------------------------------
// Misc
// ---------------------------------------------------------------------------

/** Best-effort clipboard copy; returns false when the environment refused. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // fall through to execCommand
  }
  try {
    if (typeof document === 'undefined') return false
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', 'true')
    ta.style.position = 'fixed'
    ta.style.left = '-9999px'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    let ok = false
    const exec = (document as unknown as { execCommand?: (cmd: string) => boolean }).execCommand
    if (typeof exec === 'function') ok = exec.call(document, 'copy')
    ta.remove()
    return ok
  } catch {
    return false
  }
}

export function errorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error && typeof (error as { message?: unknown }).message === 'string') {
    return (error as { message: string }).message
  }
  return String(error)
}

export function errorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error && typeof (error as { code?: unknown }).code === 'string') {
    return (error as { code: string }).code
  }
  return ''
}

export function isAbortError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const name = (error as { name?: unknown }).name
  return name === 'AbortError' || errorCode(error).includes('aborted')
}

/** Deterministic, collision-resistant-enough id for import requests / drafts. */
export function randomId(prefix = 'mcb'): string {
  try {
    const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto
    if (c && typeof c.randomUUID === 'function') return `${prefix}-${c.randomUUID()}`
  } catch {
    // ignore
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}
