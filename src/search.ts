/**
 * Host-side full-text search and shared scope/filter helpers.
 *
 * The UI filters/sorts locally from EntrySummary; this module is the one that
 * can read heavy transcript/note/comment text and produce source snippets. It
 * is shared with the collection_search tool so the page and the agent see the
 * same results.
 */

import { platformLabel } from './link.js'
import type { LibraryData } from './store.js'
import type {
  CollectionScope,
  CommentSnapshot,
  Counts,
  Entry,
  EntryFilters,
  SearchMatch,
  SearchRequest,
  SearchResponse,
  SearchResultItem,
  StatusFilter,
  Category,
} from './types.js'
import { activePresentation, displayHeadline } from './presentation.js'

export function isInScope(entry: Entry, scope: CollectionScope): boolean {
  switch (scope.kind) {
    case 'all':
      return true
    case 'uncategorized':
      return entry.categoryIds.length === 0
    case 'channel':
      return scope.platform === undefined || entry.platform === scope.platform
    case 'creator':
      return scope.creatorId === undefined || entry.creatorId === scope.creatorId
    case 'category':
      return scope.categoryId === undefined || entry.categoryIds.includes(scope.categoryId)
    case 'tag': {
      if (scope.range !== undefined && !isInScope(entry, scope.range)) return false
      const ids = Array.isArray(scope.tagIds) ? scope.tagIds.filter((id) => typeof id === 'string' && id !== '') : []
      if (ids.length === 0) return true
      const own = new Set((entry.tags ?? []).map((binding) => binding.tagId))
      return scope.tagMatch === 'all' ? ids.every((id) => own.has(id)) : ids.some((id) => own.has(id))
    }
    default:
      return false
  }
}

/** The design's three filter buckets: ready / processing / incomplete. */
export function statusBucket(entry: Entry): StatusFilter {
  const t = entry.status.transcript
  const c = entry.status.comments
  if (t === 'queued' || t === 'running' || c === 'queued' || c === 'running') return 'processing'
  if (
    entry.status.info === 'ready' &&
    t === 'ready' &&
    (c === 'ready' || c === 'empty' || c === 'unsupported' || c === 'unconfigured')
  ) {
    return 'ready'
  }
  return 'incomplete'
}

function dateMs(value: string | undefined): number | undefined {
  if (value === undefined || value === '') return undefined
  const time = Date.parse(value)
  return Number.isFinite(time) ? time : undefined
}

export function passesFilters(entry: Entry, filters: EntryFilters | undefined): boolean {
  if (filters === undefined) return true
  if (filters.status !== undefined && statusBucket(entry) !== filters.status) return false
  if (filters.starred !== undefined && entry.starred !== filters.starred) return false
  if (filters.hasNote !== undefined && (entry.note.trim() !== '') !== filters.hasNote) return false
  const published = dateMs(entry.publishedAt)
  if (filters.publishedFrom !== undefined) {
    const from = dateMs(filters.publishedFrom)
    if (from !== undefined && (published === undefined || published < from)) return false
  }
  if (filters.publishedTo !== undefined) {
    const to = dateMs(filters.publishedTo)
    if (to !== undefined && (published === undefined || published > to)) return false
  }
  const collected = dateMs(entry.collectedAt) ?? 0
  if (filters.collectedFrom !== undefined) {
    const from = dateMs(filters.collectedFrom)
    if (from !== undefined && collected < from) return false
  }
  if (filters.collectedTo !== undefined) {
    const to = dateMs(filters.collectedTo)
    if (to !== undefined && collected > to) return false
  }
  return true
}

export function pathForEntry(data: LibraryData, entry: Entry): string[] {
  const creator = entry.creatorId === undefined ? undefined : data.creators.find((c) => c.id === entry.creatorId)
  const categoryNames = entry.categoryIds.flatMap((categoryId) => {
    const category = data.categories.find((t) => t.id === categoryId)
    return category === undefined ? [] : [category.name]
  })
  return [
    platformLabel(entry.platform),
    creator?.name ?? entry.authorName ?? '未知博主',
    categoryNames.length > 0 ? categoryNames.join('、') : '未归类',
  ]
}

export function categoryNameOf(data: Pick<LibraryData, 'categories'>, categoryId: string | null): string | undefined {
  if (categoryId === null) return undefined
  return data.categories.find((category: Category) => category.id === categoryId)?.name
}

/** Display names of an entry's categories in its own assignment order. */
export function categoryNamesOf(data: Pick<LibraryData, 'categories'>, entry: Pick<Entry, 'categoryIds'>): string[] {
  return entry.categoryIds.flatMap((categoryId) => {
    const category = data.categories.find((item) => item.id === categoryId)
    return category === undefined ? [] : [category.name]
  })
}

/** Counts used by the tree and the board header. */
export function buildCounts(data: Pick<LibraryData, 'entries'>): Counts {
  const counts: Counts = {
    all: data.entries.length,
    uncategorized: 0,
    byChannel: {},
    byCreator: {},
    byCategory: {},
    byTag: {},
    tagged: 0,
    tagAssignments: 0,
    ready: 0,
    processing: 0,
    incomplete: 0,
  }
  for (const entry of data.entries) {
    if (entry.categoryIds.length === 0) counts.uncategorized += 1
    for (const categoryId of new Set(entry.categoryIds)) {
      counts.byCategory[categoryId] = (counts.byCategory[categoryId] ?? 0) + 1
    }
    const tagIds = new Set((entry.tags ?? []).map((binding) => binding.tagId))
    if (tagIds.size > 0) counts.tagged += 1
    for (const tagId of tagIds) {
      counts.byTag[tagId] = (counts.byTag[tagId] ?? 0) + 1
      counts.tagAssignments += 1
    }
    counts.byChannel[entry.platform] = (counts.byChannel[entry.platform] ?? 0) + 1
    if (entry.creatorId !== undefined) {
      counts.byCreator[entry.creatorId] = (counts.byCreator[entry.creatorId] ?? 0) + 1
    }
    counts[statusBucket(entry)] += 1
  }
  return counts
}

export function latestSnapshot(entry: Entry): CommentSnapshot | undefined {
  return entry.commentSnapshots[entry.commentSnapshots.length - 1]
}

/** Cut a snippet around `index` (first matched token) without splitting code points badly. */
export function snippetAround(text: string, index: number, queryLength: number, radius = 46): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  if (flat.length <= radius * 2 + queryLength) return flat
  const start = Math.max(0, index - radius)
  const end = Math.min(flat.length, index + queryLength + radius)
  return `${start > 0 ? '…' : ''}${flat.slice(start, end)}${end < flat.length ? '…' : ''}`
}

interface FieldHit {
  field: SearchMatch['field']
  text: string
  paragraphIndex?: number
  commentRank?: number
}

function fieldHits(data: LibraryData, entry: Entry): FieldHit[] {
  const creator = entry.creatorId === undefined ? undefined : data.creators.find((c) => c.id === entry.creatorId)
  const categories = entry.categoryIds.flatMap((categoryId) => {
    const category = data.categories.find((t) => t.id === categoryId)
    return category === undefined ? [] : [category]
  })
  const hits: FieldHit[] = []
  if (entry.title !== undefined && entry.title !== '') hits.push({ field: 'title', text: entry.title })
  const presentation = activePresentation(entry)
  if (presentation !== undefined) {
    if (presentation.headline !== undefined && presentation.headline !== entry.title) {
      hits.push({ field: 'title', text: presentation.headline })
    }
    if (presentation.summary !== undefined) hits.push({ field: 'summary', text: presentation.summary })
  }
  if (creator !== undefined) hits.push({ field: 'creator', text: creator.name })
  else if (entry.authorName !== undefined) hits.push({ field: 'creator', text: entry.authorName })
  for (const category of categories) hits.push({ field: 'category', text: category.name })
  for (const binding of entry.tags ?? []) {
    const tag = data.tags.find((item) => item.id === binding.tagId)
    if (tag !== undefined) hits.push({ field: 'tag', text: tag.name })
  }
  if (entry.note.trim() !== '') hits.push({ field: 'note', text: entry.note })
  if (entry.transcript !== undefined) {
    entry.transcript.paragraphs.forEach((paragraph, paragraphIndex) => {
      hits.push({ field: 'transcript', text: paragraph.text, paragraphIndex })
    })
    if (entry.transcript.paragraphs.length === 0 && entry.transcript.text !== '') {
      hits.push({ field: 'transcript', text: entry.transcript.text })
    }
  }
  const snapshot = latestSnapshot(entry)
  if (snapshot !== undefined) {
    for (const comment of snapshot.items) {
      hits.push({ field: 'comments', text: comment.text, commentRank: comment.rank })
    }
  }
  return hits
}

/**
 * Search the original caption, derived short headline/summary, creator, category,
 * transcript, note and collected comment text.
 * Every whitespace-separated token must appear somewhere in the entry's
 * searchable text; each field that contains a token yields one snippet.
 */
export function searchLibrary(data: LibraryData, request: SearchRequest): SearchResponse {
  const query = request.query.trim()
  if (query === '') {
    return { query, scope: request.scope, items: [], total: 0 }
  }
  const tokens = query.toLowerCase().split(/\s+/).filter((token) => token !== '')
  const items: SearchResultItem[] = []
  for (const entry of data.entries) {
    if (!isInScope(entry, request.scope)) continue
    if (!passesFilters(entry, request.filters)) continue
    const hits = fieldHits(data, entry)
    const haystack = hits.map((hit) => hit.text).join('\n').toLowerCase()
    if (!tokens.every((token) => haystack.includes(token))) continue
    const matches: SearchMatch[] = []
    for (const hit of hits) {
      const lower = hit.text.toLowerCase()
      let firstIndex = -1
      let matchedLength = 0
      for (const token of tokens) {
        const index = lower.indexOf(token)
        if (index === -1) continue
        if (firstIndex === -1 || index < firstIndex) {
          firstIndex = index
          matchedLength = token.length
        }
      }
      if (firstIndex === -1) continue
      if (matches.some((m) => m.field === hit.field && m.paragraphIndex === hit.paragraphIndex && m.commentRank === hit.commentRank)) {
        continue
      }
      const match: SearchMatch = {
        field: hit.field,
        snippet: snippetAround(hit.text, firstIndex, matchedLength),
      }
      if (hit.paragraphIndex !== undefined) match.paragraphIndex = hit.paragraphIndex
      if (hit.commentRank !== undefined) match.commentRank = hit.commentRank
      matches.push(match)
      if (matches.length >= 6) break
    }
    if (matches.length === 0) continue
    items.push({
      entryId: entry.id,
      title: displayHeadline(entry),
      path: pathForEntry(data, entry),
      matches,
    })
  }
  items.sort((a, b) => {
    const ea = data.entries.find((e) => e.id === a.entryId)
    const eb = data.entries.find((e) => e.id === b.entryId)
    return (eb?.updatedAt ?? '').localeCompare(ea?.updatedAt ?? '')
  })
  return { query, scope: request.scope, items, total: items.length }
}
