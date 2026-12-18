// @vitest-environment jsdom
/**
 * Client UI logic tests + a light render smoke test for the board page and the
 * client entry registration. Pure logic lives in src/client/logic.ts so most
 * cases run without React.
 */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ClientContext } from '../src/client/contracts.js'
import type { CollectionApi } from '../src/client/api.js'
import { BoardPage } from '../src/client/board.js'
import { apply } from '../src/client/index.js'
import { MCB_CSS } from '../src/client/styles.js'
import { titleFingerprint } from '../src/presentation.js'
import {
  applyFilters,
  attentionCount,
  buildEntryMarkdown,
  classifyEmpty,
  completenessText,
  countActiveFilters,
  dateBound,
  filterChips,
  formatDate,
  formatDateTimeShort,
  formatDuration,
  formatSeconds,
  hasActiveWork,
  highlightRanges,
  inScope,
  lastAttemptAt,
  matchFocusFrom,
  needsAttention,
  normalizeFilters,
  normalizeScope,
  removeFilterChip,
  sameScope,
  scopeCount,
  scopeLabel,
  segmentByQuery,
  sortEntries,
  statusFilterKind,
  suggestionView,
  tabForMatch,
  toSearchScope,
} from '../src/client/logic.js'
import type {
  Creator,
  Entry,
  EntryDetail,
  EntrySummary,
  LibrarySnapshot,
  PreviewImportResponse,
  TaskRecord,
  TaskStep,
  Category,
  CategorySuggestion,
  Tag,
} from '../src/types.js'
import { PANEL_ID } from '../src/types.js'

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function entry(overrides: Partial<EntrySummary> & { id: string }): EntrySummary {
  return {
    platform: 'douyin',
    url: 'https://www.douyin.com/video/' + overrides.id,
    collectedAt: '2024-05-02T10:00:00',
    updatedAt: '2024-05-02T10:00:00',
    categoryIds: [],
    categorySource: 'uncategorized',
    tags: [],
    starred: false,
    hasNote: false,
    noteLength: 0,
    status: { info: 'ready', transcript: 'ready', comments: 'ready' },
    sourceStatus: 'resolved',
    importSource: 'single',
    ...overrides,
  }
}

function suggestion(overrides: Partial<CategorySuggestion> = {}): CategorySuggestion {
  return {
    id: 's1',
    entryId: 'e1',
    transcriptId: 'tr1',
    transcriptVersion: 1,
    createdAt: '2024-05-02T10:05:00',
    status: 'ready',
    candidate: { kind: 'existing', categoryName: '商业观察', categoryId: 't1' },
    provider: 'dsh',
    model: 'default',
    modelLabel: 'DSH 默认模型',
    ...overrides,
  }
}

function creator(overrides: Partial<Creator> & { id: string }): Creator {
  return {
    platform: 'douyin',
    platformId: 'p-' + overrides.id,
    name: '小Lin说',
    order: 0,
    createdAt: '2024-01-01T00:00:00',
    updatedAt: '2024-01-01T00:00:00',
    ...overrides,
  }
}

function category(overrides: Partial<Category> & { id: string }): Category {
  return {
    name: '商业观察',
    order: 0,
    createdAt: '2024-01-01T00:00:00',
    updatedAt: '2024-01-01T00:00:00',
    ...overrides,
  }
}

function task(overrides: Partial<TaskRecord> & { id: string }): TaskRecord {
  return {
    entryId: 'e1',
    kind: 'import',
    state: 'queued',
    steps: [],
    createdAt: '2024-05-02T10:00:00',
    updatedAt: '2024-05-02T10:00:00',
    ...overrides,
  }
}

function makeSnapshot(overrides: Partial<LibrarySnapshot> = {}): LibrarySnapshot {
  return {
    revision: 1,
    generatedAt: '2024-05-02T10:00:00',
    entries: [],
    creators: [],
    categories: [],
    tags: [],
    tasks: [],
    conversations: [],
    counts: { all: 0, uncategorized: 0, byChannel: {}, byCreator: {}, byCategory: {},
      byTag: {},
      tagged: 0,
      tagAssignments: 0, ready: 0, processing: 0, incomplete: 0 },
    settings: {
      autoSuggest: true,
      autoTag: true,
      autoPresentation: true,
      suggestionModel: { mode: 'follow-default' },
      transcription: { providers: [] },
      collection: {},
      tempMedia: { autoCleanup: true },
    },
    health: {
      checkedAt: '2024-05-02T10:00:00',
      items: [],
      ffmpeg: { status: 'unchecked' },
      tempDir: { status: 'ok', path: '/tmp/mcb' },
      builtinDouyin: { status: 'ok', message: '内置链路可用' },
      transcription: [],
      model: { status: 'ready', defaultLabel: 'DSH 默认模型' },
      leftoverCount: 0,
    },
    capabilities: [],
    models: { defaultLabel: 'DSH 默认模型', options: [], failures: [] },
    maintenance: { leftoverCount: 0 },
    dataDir: '/tmp/media-collection-board',
    ...overrides,
  }
}

function fullEntry(overrides: Partial<Entry> = {}): Entry {
  return {
    id: 'e1',
    platform: 'douyin',
    url: 'https://www.douyin.com/video/1',
    canonicalKey: 'video:douyin:1',
    title: '一条测试收藏',
    collectedAt: '2024-05-02T10:00:00',
    updatedAt: '2024-05-02T10:00:00',
    categoryIds: ['t1'],
    categorySource: 'adopted',
    starred: false,
    note: '原有笔记',
    status: { info: 'ready', transcript: 'ready', comments: 'ready' },
    transcript: {
      id: 'tr1',
      text: '这是文字稿正文第一段。\n\n这是第二段。',
      paragraphs: [{ text: '这是文字稿正文第一段。' }, { text: '这是第二段。' }],
      source: 'speech-transcription',
      providerLabel: '硅基流动 SenseVoice',
      createdAt: '2024-05-02T10:03:00',
      version: 1,
      state: 'ready',
    },
    commentSnapshots: [
      {
        id: 'cs1',
        collectedAt: '2024-05-02T10:04:00',
        sortBasis: 'likes',
        sortLabel: '按点赞数排序',
        providerId: 'builtin',
        providerLabel: '内置',
        items: [{ rank: 1, text: '很棒的评论', author: '观众甲', likesText: '1.2 万' }],
        totalVisible: 1,
      },
    ],
    sourceStatus: 'resolved',
    importSource: 'single',
    ...overrides,
  }
}

function fakeApi(snapshot: LibrarySnapshot, detail?: EntryDetail | null): CollectionApi & Record<string, ReturnType<typeof vi.fn>> {
  const api: Record<string, unknown> = {
    snapshot: vi.fn(async () => snapshot),
    getEntry: vi.fn(async (id: string) => ({ detail: detail && detail.entry.id === id ? detail : null })),
    search: vi.fn(async (req: { query: string; scope: unknown }) => ({ query: req.query, scope: req.scope, items: [], total: 0 })),
    listConversations: vi.fn(async () => ({ conversations: [] })),
    getConversationLink: vi.fn(async () => ({ link: null })),
    bindConversationWorkspace: vi.fn(async (root: string) => ({
      workspace: { root, boundAt: '2026-12-14T13:00:00.000Z' },
    })),
    clearConversationWorkspace: vi.fn(async () => ({ workspace: null })),
    conversationDestination: vi.fn(async () => ({ bound: false })),
    prepareConversationWorkspace: vi.fn(async () => ({ bound: false })),
    linkConversation: vi.fn(async () => ({ link: { id: 'link-1' } })),
    updateEntry: vi.fn(async () => ({ entry: snapshot.entries[0] })),
    previewImport: vi.fn(async () => ({ candidates: [], needsChoice: false })),
    confirmImport: vi.fn(async () => ({ entries: [], createdIds: [], existingIds: [], taskIds: [] })),
    cleanupTemp: vi.fn(async () => ({ health: snapshot.health, maintenance: snapshot.maintenance })),
    refreshHealth: vi.fn(async () => ({ health: snapshot.health })),
    updateSettings: vi.fn(async () => ({})),
    retryTaskStep: vi.fn(async () => ({ task: snapshot.tasks[0] })),
    cancelTask: vi.fn(async () => ({ task: snapshot.tasks[0] })),
    refreshEntry: vi.fn(async () => ({ taskId: 'task-refresh' })),
    regeneratePresentation: vi.fn(async () => ({ entry: snapshot.entries[0] })),
    createCategory: vi.fn(async (req: { name: string }) => ({ category: { id: 'new-cat', name: req.name, order: 0, createdAt: '2024-01-01T00:00:00', updatedAt: '2024-01-01T00:00:00' } })),
    renameCategory: vi.fn(async (req: { id: string; name: string }) => ({ category: { id: req.id, name: req.name, order: 0, createdAt: '2024-01-01T00:00:00', updatedAt: '2024-01-01T00:00:00' } })),
    reorderCategories: vi.fn(async () => ({ categories: snapshot.categories })),
    deleteCategory: vi.fn(async (req: { id: string }) => ({ deletedCategoryId: req.id, movedEntryIds: [] })),
    mergeCategories: vi.fn(async (req: { targetId: string }) => ({ targetCategory: snapshot.categories.find((item) => item.id === req.targetId) ?? snapshot.categories[0], movedEntryIds: [], removedCategoryId: 'removed' })),
    removeEntryTag: vi.fn(async () => ({ entry: snapshot.entries[0] })),
    restoreEntryTag: vi.fn(async () => ({ entry: snapshot.entries[0] })),
    regenerateEntryTags: vi.fn(async () => ({ entry: snapshot.entries[0] })),
    dismissMigration: vi.fn(async () => ({ dismissed: true })),
    adoptSuggestion: vi.fn(async () => ({ entry: snapshot.entries[0], previousCategoryIds: [] })),
    dismissSuggestion: vi.fn(async () => ({ entry: snapshot.entries[0] })),
    regenerateSuggestion: vi.fn(async () => ({ entry: snapshot.entries[0] })),
  }
  return api as unknown as CollectionApi & Record<string, ReturnType<typeof vi.fn>>
}

// ---------------------------------------------------------------------------
// Pure logic
// ---------------------------------------------------------------------------

describe('empty-state classification', () => {
  it('distinguishes the four empty states', () => {
    expect(classifyEmpty({ totalEntries: 0, scopedCount: 0, visibleCount: 0, query: '', filterCount: 0 })).toBe('library')
    expect(classifyEmpty({ totalEntries: 8, scopedCount: 0, visibleCount: 0, query: '', filterCount: 0 })).toBe('category')
    expect(classifyEmpty({ totalEntries: 8, scopedCount: 3, visibleCount: 0, query: '', filterCount: 2 })).toBe('filtered')
    expect(classifyEmpty({ totalEntries: 8, scopedCount: 3, visibleCount: 0, query: '剪辑', filterCount: 0 })).toBe('search')
  })

  it('prefers search over other empty states and returns null when content is visible', () => {
    expect(classifyEmpty({ totalEntries: 0, scopedCount: 0, visibleCount: 0, query: '一个词', filterCount: 3 })).toBe('search')
    expect(classifyEmpty({ totalEntries: 0, scopedCount: 0, visibleCount: 1, query: '', filterCount: 0 })).toBeNull()
    expect(classifyEmpty({ totalEntries: 5, scopedCount: 2, visibleCount: 2, query: '', filterCount: 1 })).toBeNull()
  })

  it('treats category-empty as category even with active filters', () => {
    expect(classifyEmpty({ totalEntries: 5, scopedCount: 0, visibleCount: 0, query: '', filterCount: 2 })).toBe('category')
  })
})

describe('status filter kinds', () => {
  it('maps ready / processing / incomplete from per-item states', () => {
    expect(statusFilterKind(entry({ id: 'a' }))).toBe('ready')
    expect(statusFilterKind(entry({ id: 'b', status: { info: 'ready', transcript: 'ready', comments: 'unsupported' } }))).toBe('ready')
    expect(statusFilterKind(entry({ id: 'c', status: { info: 'ready', transcript: 'ready', comments: 'empty' } }))).toBe('ready')
    expect(statusFilterKind(entry({ id: 'd', status: { info: 'ready', transcript: 'running', comments: 'ready' } }))).toBe('processing')
    expect(statusFilterKind(entry({ id: 'e', status: { info: 'ready', transcript: 'ready', comments: 'queued' } }))).toBe('processing')
    expect(statusFilterKind(entry({ id: 'f', status: { info: 'ready', transcript: 'failed', comments: 'ready' } }))).toBe('incomplete')
    expect(statusFilterKind(entry({ id: 'g', status: { info: 'ready', transcript: 'unavailable', comments: 'ready' } }))).toBe('incomplete')
    expect(statusFilterKind(entry({ id: 'h', status: { info: 'ready', transcript: 'ready', comments: 'failed' } }))).toBe('incomplete')
    expect(statusFilterKind(entry({ id: 'i', status: { info: 'failed', transcript: 'ready', comments: 'ready' } }))).toBe('ready')
  })
})

describe('applyFilters', () => {
  const readyStar = entry({ id: 'ready-star', starred: true, hasNote: true })
  const processing = entry({
    id: 'processing',
    status: { info: 'ready', transcript: 'running', comments: 'ready' },
    publishedAt: '2024-05-20T08:00:00',
  })
  const incomplete = entry({
    id: 'incomplete',
    status: { info: 'ready', transcript: 'failed', comments: 'ready' },
    publishedAt: '2024-03-10T08:00:00',
  })
  const missingDate = entry({ id: 'missing-date', collectedAt: '2024-06-15T09:00:00' })
  const all = [readyStar, processing, incomplete, missingDate]

  it('filters by status', () => {
    expect(applyFilters(all, { status: 'ready' }).map((e) => e.id)).toEqual(['ready-star', 'missing-date'])
    expect(applyFilters(all, { status: 'processing' }).map((e) => e.id)).toEqual(['processing'])
    expect(applyFilters(all, { status: 'incomplete' }).map((e) => e.id)).toEqual(['incomplete'])
  })

  it('filters by starred and hasNote', () => {
    expect(applyFilters(all, { starred: true }).map((e) => e.id)).toEqual(['ready-star'])
    expect(applyFilters(all, { hasNote: true }).map((e) => e.id)).toEqual(['ready-star'])
    // falsy / absent flags mean "no filter"
    expect(applyFilters(all, {})).toHaveLength(4)
  })

  it('filters by published range and excludes entries without a publishedAt', () => {
    expect(applyFilters(all, { publishedFrom: '2024-04-01', publishedTo: '2024-05-31' }).map((e) => e.id)).toEqual(['processing'])
    expect(applyFilters(all, { publishedFrom: '2024-01-01' }).map((e) => e.id)).toEqual(['processing', 'incomplete'])
    expect(applyFilters(all, { publishedTo: '2024-03-31' }).map((e) => e.id)).toEqual(['incomplete'])
  })

  it('includes the whole end day for date-only bounds', () => {
    const list = [entry({ id: 'x', publishedAt: '2024-05-31T20:30:00' })]
    expect(applyFilters(list, { publishedFrom: '2024-05-31', publishedTo: '2024-05-31' })).toHaveLength(1)
    expect(applyFilters(list, { publishedTo: '2024-05-30' })).toHaveLength(0)
    expect(dateBound('2024-05-31', true)! > dateBound('2024-05-31', false)!).toBe(true)
  })

  it('filters by collected range', () => {
    expect(applyFilters(all, { collectedFrom: '2024-06-01' }).map((e) => e.id)).toEqual(['missing-date'])
    expect(applyFilters(all, { collectedTo: '2024-05-31' }).map((e) => e.id)).toEqual(['ready-star', 'processing', 'incomplete'])
  })

  it('combines filters with AND semantics', () => {
    expect(applyFilters(all, { status: 'ready', starred: true }).map((e) => e.id)).toEqual(['ready-star'])
    expect(applyFilters(all, { status: 'processing', starred: true })).toHaveLength(0)
  })
})

describe('sortEntries', () => {
  const a = entry({ id: 'a', title: 'Bravo', collectedAt: '2024-05-01T10:00:00', publishedAt: '2024-01-10T00:00:00' })
  const b = entry({ id: 'b', title: 'Alpha', collectedAt: '2024-05-03T10:00:00', publishedAt: '2024-03-10T00:00:00' })
  const c = entry({ id: 'c', title: 'Charlie', collectedAt: '2024-05-02T10:00:00' }) // no publishedAt
  const d = entry({ id: 'd', title: undefined, collectedAt: '2024-05-04T10:00:00', publishedAt: '2024-02-10T00:00:00' })
  const list = [a, b, c, d]

  it('defaults to collected-desc', () => {
    expect(sortEntries(list, 'collected-desc').map((e) => e.id)).toEqual(['d', 'b', 'c', 'a'])
  })

  it('sorts published desc with missing dates LAST', () => {
    expect(sortEntries(list, 'published-desc').map((e) => e.id)).toEqual(['b', 'd', 'a', 'c'])
  })

  it('sorts published asc with missing dates still LAST', () => {
    expect(sortEntries(list, 'published-asc').map((e) => e.id)).toEqual(['a', 'd', 'b', 'c'])
  })

  it('sorts by title (zh localeCompare) and treats a missing title as 待识别视频', () => {
    const ids = sortEntries(list, 'title-asc').map((e) => e.id)
    expect(ids).toHaveLength(4)
    // Alpha (b) < Bravo (a) < Charlie (c) in any collation
    expect(ids.indexOf('b')).toBeLessThan(ids.indexOf('a'))
    expect(ids.indexOf('a')).toBeLessThan(ids.indexOf('c'))
    // a missing title sorts exactly as the literal fallback 待识别视频
    const withMissing = sortEntries([entry({ id: 'x' }), entry({ id: 'y', title: 'Alpha' })], 'title-asc').map((e) => e.id)
    const withLiteral = sortEntries(
      [entry({ id: 'x', title: '待识别视频' }), entry({ id: 'y', title: 'Alpha' })],
      'title-asc',
    ).map((e) => e.id)
    expect(withMissing).toEqual(withLiteral)
  })

  it('does not mutate the input array', () => {
    const before = list.map((e) => e.id)
    sortEntries(list, 'published-asc')
    expect(list.map((e) => e.id)).toEqual(before)
  })
})

describe('scope mapping and labels', () => {
  const creators = [creator({ id: 'c1', name: '小Lin说' }), creator({ id: 'c2', name: '数码老王', order: 1 })]
  const categories = [category({ id: 't1', name: '商业观察' })]

  it('maps tree nodes to search scopes (stripping unrelated fields)', () => {
    expect(toSearchScope(undefined)).toEqual({ kind: 'all' })
    expect(toSearchScope({ kind: 'all' })).toEqual({ kind: 'all' })
    expect(toSearchScope({ kind: 'uncategorized' })).toEqual({ kind: 'uncategorized' })
    expect(toSearchScope({ kind: 'channel', platform: 'douyin', creatorId: 'ignored' } as never)).toEqual({
      kind: 'channel',
      platform: 'douyin',
    })
    expect(toSearchScope({ kind: 'creator', creatorId: 'c1', categoryId: 'ignored' } as never)).toEqual({
      kind: 'creator',
      creatorId: 'c1',
    })
    expect(toSearchScope({ kind: 'category', creatorId: 'c1', categoryId: 't1', platform: 'ignored' } as never)).toEqual({
      kind: 'category',
      categoryId: 't1',
    })
  })

  it('compares scopes structurally', () => {
    expect(sameScope({ kind: 'all' }, { kind: 'all' })).toBe(true)
    expect(sameScope({ kind: 'channel', platform: 'douyin' }, { kind: 'channel', platform: 'douyin' })).toBe(true)
    expect(sameScope({ kind: 'creator', creatorId: 'c1' }, { kind: 'creator', creatorId: 'c2' })).toBe(false)
  })

  it('builds paths and labels with creator/category names', () => {
    expect(scopeLabel({ kind: 'all' }, creators, categories)).toBe('全部收藏')
    expect(scopeLabel({ kind: 'uncategorized' }, creators, categories)).toBe('未归类')
    expect(scopeLabel({ kind: 'channel', platform: 'douyin' }, creators, categories)).toBe('抖音')
    expect(scopeLabel({ kind: 'creator', creatorId: 'c1' }, creators, categories)).toBe('抖音 › 小Lin说')
    expect(scopeLabel({ kind: 'category', creatorId: 'c1', categoryId: 't1' }, creators, categories)).toBe('商业观察')
    expect(scopeLabel({ kind: 'creator', creatorId: 'missing' }, creators, categories)).toBe('未知博主')
  })

  it('projects counts and entries into a scope', () => {
    const counts = {
      all: 5,
      uncategorized: 1,
      byChannel: { douyin: 5 },
      byCreator: { c1: 3 },
      byCategory: { t1: 2 },
      byTag: {},
      tagged: 0,
      tagAssignments: 0,
      ready: 2,
      processing: 1,
      incomplete: 2,
    }
    expect(scopeCount({ kind: 'all' }, counts)).toBe(5)
    expect(scopeCount({ kind: 'uncategorized' }, counts)).toBe(1)
    expect(scopeCount({ kind: 'channel', platform: 'douyin' }, counts)).toBe(5)
    expect(scopeCount({ kind: 'creator', creatorId: 'c1' }, counts)).toBe(3)
    expect(scopeCount({ kind: 'category', categoryId: 't1' }, counts)).toBe(2)
    expect(inScope(entry({ id: 'x', categoryIds: [] }), { kind: 'uncategorized' })).toBe(true)
    expect(inScope(entry({ id: 'x', categoryIds: ['t1'], creatorId: 'c1' }), { kind: 'category', creatorId: 'c1', categoryId: 't1' })).toBe(true)
    expect(inScope(entry({ id: 'x', categoryIds: ['t2'], creatorId: 'c1' }), { kind: 'category', creatorId: 'c1', categoryId: 't1' })).toBe(false)
    expect(
      inScope(entry({ id: 'x', categoryIds: ['t1', 't2'] }), { kind: 'category', categoryId: 't2' }),
    ).toBe(true)
    expect(inScope(entry({ id: 'x', categoryIds: ['t1'] }), { kind: 'uncategorized' })).toBe(false)
    expect(inScope(entry({ id: 'x', platform: 'douyin' }), { kind: 'channel', platform: 'douyin' })).toBe(true)
    expect(inScope(entry({ id: 'x', creatorId: 'c1' }), { kind: 'creator', creatorId: 'c1' })).toBe(true)
  })

  it('defensively normalizes stored filters and scopes', () => {
    expect(normalizeFilters(null)).toEqual({})
    expect(normalizeFilters({ status: 'ready', starred: true, hasNote: 'yes', publishedFrom: ' 2024-01-01 ', bogus: 1 })).toEqual({
      status: 'ready',
      starred: true,
      publishedFrom: '2024-01-01',
    })
    expect(normalizeFilters({ status: 'nope', starred: false })).toEqual({})
    expect(normalizeScope({ kind: 'category', categoryId: 't1' })).toEqual({ kind: 'category', categoryId: 't1' })
    expect(normalizeScope({ kind: 'channel', platform: 'douyin' })).toEqual({ kind: 'channel', platform: 'douyin' })
    expect(normalizeScope({ kind: 'bogus' })).toEqual({ kind: 'all' })
  })
})

describe('filter chips', () => {
  it('builds removable chips and counts active filters', () => {
    const filters = {
      status: 'ready' as const,
      starred: true,
      hasNote: true,
      publishedFrom: '2024-01-01',
      collectedTo: '2024-12-31',
    }
    const chips = filterChips(filters)
    expect(chips.map((chip) => chip.key)).toEqual(['status', 'starred', 'hasNote', 'published', 'collected'])
    expect(chips[0].label).toBe('状态：已就绪')
    expect(chips[3].label).toBe('发布时间：2024-01-01 ~ 至今')
    expect(countActiveFilters(filters)).toBe(5)
    expect(countActiveFilters({})).toBe(0)
    expect(removeFilterChip(filters, 'published')).toEqual({
      status: 'ready',
      starred: true,
      hasNote: true,
      collectedTo: '2024-12-31',
    })
    expect(removeFilterChip(filters, 'starred').starred).toBeUndefined()
  })
})

describe('search highlighting', () => {
  it('finds case-insensitive non-overlapping ranges', () => {
    expect(highlightRanges('Hello hello HELLO', 'hello')).toEqual([
      { start: 0, end: 5 },
      { start: 6, end: 11 },
      { start: 12, end: 17 },
    ])
    expect(highlightRanges('aaaa', 'aa')).toEqual([
      { start: 0, end: 2 },
      { start: 2, end: 4 },
    ])
    expect(highlightRanges('text', '')).toEqual([])
    expect(highlightRanges('', 'x')).toEqual([])
    expect(highlightRanges('abc', 'zz')).toEqual([])
  })

  it('treats regex metacharacters literally', () => {
    expect(highlightRanges('a.b axb a.b', 'a.b')).toEqual([
      { start: 0, end: 3 },
      { start: 8, end: 11 },
    ])
    expect(segmentByQuery('price is $5 (USD)', '$5 (')).toEqual([
      { text: 'price is ', match: false },
      { text: '$5 (', match: true },
      { text: 'USD)', match: false },
    ])
  })

  it('segments text into plain and matched pieces', () => {
    expect(segmentByQuery('收藏看板：把收藏变成资料', '收藏')).toEqual([
      { text: '', match: false },
      { text: '收藏', match: true },
      { text: '看板：把', match: false },
      { text: '收藏', match: true },
      { text: '变成资料', match: false },
    ].filter((segment) => segment.text !== ''))
    expect(segmentByQuery('没有命中', 'xyz')).toEqual([{ text: '没有命中', match: false }])
    expect(segmentByQuery('', 'xyz')).toEqual([])
  })

  it('maps search matches to reading tabs', () => {
    const base = { query: '剪辑' }
    expect(tabForMatch(null)).toBe('transcript')
    expect(tabForMatch(matchFocusFrom('q', { field: 'transcript', snippet: '…', paragraphIndex: 2 }))).toBe('transcript')
    expect(tabForMatch(matchFocusFrom('q', { field: 'comments', snippet: '…', commentRank: 3 }))).toBe('comments')
    expect(tabForMatch(matchFocusFrom('q', { field: 'note', snippet: '…' }))).toBe('notes')
    expect(matchFocusFrom('剪辑', { field: 'transcript', snippet: 'x', paragraphIndex: 2 })).toMatchObject({
      query: '剪辑',
      field: 'transcript',
      paragraphIndex: 2,
    })
    void base
  })
})

describe('suggestion + status wording', () => {
  it('maps suggestion states to one-line text and available actions', () => {
    expect(suggestionView(undefined)).toBeNull()
    expect(suggestionView(suggestion({ status: 'generating' }))).toMatchObject({ text: '正在自动归类…', canAdopt: false })
    expect(suggestionView(suggestion({ status: 'ready' }))).toMatchObject({ text: '建议主题：商业观察', canAdopt: true })
    expect(
      suggestionView(suggestion({ status: 'ready', candidate: { kind: 'new', name: '内容方法' } })),
    ).toMatchObject({ text: '建议新分类：内容方法', canAdopt: true })
    expect(suggestionView(suggestion({ status: 'ready', candidate: { kind: 'none' } }))).toMatchObject({
      text: '没有可自动归类的主题',
      canAdopt: false,
    })
    expect(
      suggestionView(
        suggestion({
          status: 'ready',
          candidate: {
            kind: 'multiple',
            items: [
              { kind: 'existing', categoryId: 't1', categoryName: '商业观察' },
              { kind: 'new', name: '内容方法' },
            ],
          },
        }),
      ),
    ).toMatchObject({ text: '建议分类：商业观察、内容方法', canAdopt: true, canDismiss: true })
    expect(suggestionView(suggestion({ status: 'stale' }))).toMatchObject({
      text: '内容变了，旧分类建议已过期',
      canRegenerate: true,
    })
    expect(suggestionView(suggestion({ status: 'failed' }))).toMatchObject({
      text: '暂时没有自动归类结果',
      canRegenerate: true,
    })
    expect(suggestionView(suggestion({ status: 'none' }))).toMatchObject({ text: '没有可自动归类的主题' })
    expect(suggestionView(suggestion({ status: 'adopted' }))).toBeNull()
  })

  it('writes completeness text for dock cards without inventing data', () => {
    expect(completenessText({ transcript: 'ready', comments: 'ready' }, 10)).toBe('文字稿就绪 · 热门评论已采集 10 条')
    expect(completenessText({ transcript: 'running', comments: 'unsupported' })).toBe(
      '文字稿处理中 · 热门评论未采集（当前没有可用能力）',
    )
    expect(completenessText({ transcript: 'failed', comments: 'empty' })).toBe('文字稿失败 · 当前没有可见评论')
  })

  it('formats dates, durations and timestamps', () => {
    expect(formatDate('2024-05-02T10:00:00')).toBe('2024-05-02')
    expect(formatDate(undefined)).toBe('')
    expect(formatDate('not-a-date')).toBe('')
    expect(formatDateTimeShort('2024-12-14T21:30:00')).toBe('12 月 14 日 21:30')
    expect(formatDuration(75)).toBe('01:15')
    expect(formatDuration(3661)).toBe('1:01:01')
    expect(formatDuration(undefined)).toBe('')
    expect(formatDuration(-4)).toBe('')
    expect(formatSeconds(undefined)).toBe('')
    expect(formatSeconds(42)).toBe('00:42')
  })
})

describe('attention + tasks', () => {
  it('counts active tasks and entries needing attention', () => {
    const snap = makeSnapshot({
      tasks: [task({ id: 't1', state: 'running' }), task({ id: 't2', state: 'succeeded' })],
      entries: [
        entry({ id: 'a' }),
        entry({ id: 'b', status: { info: 'ready', transcript: 'failed', comments: 'ready' } }),
        entry({ id: 'c', suggestion: suggestion({ status: 'failed' }) }),
        entry({ id: 'd', status: { info: 'ready', transcript: 'ready', comments: 'unsupported' } }),
      ],
    })
    expect(attentionCount(snap)).toBe(3) // running task + b (failed transcript) + c (failed suggestion)
    expect(attentionCount(null)).toBe(0)
    expect(needsAttention(entry({ id: 'x', status: { info: 'ready', transcript: 'unavailable', comments: 'ready' } }))).toBe(true)
    expect(needsAttention(entry({ id: 'y' }))).toBe(false)
    expect(hasActiveWork(snap)).toBe(true)
    expect(hasActiveWork(makeSnapshot())).toBe(false)
  })

  it('derives the last attempt time from step timestamps', () => {
    const t = task({
      id: 't1',
      updatedAt: '2024-05-02T10:00:00',
      steps: [
        { key: 'fetch-info', label: '读取信息', state: 'done', attempts: 1, finishedAt: '2024-05-02T10:01:00' },
        { key: 'transcribe', label: '转写', state: 'failed', attempts: 2, startedAt: '2024-05-02T10:02:00', finishedAt: '2024-05-02T10:05:00' },
      ],
    })
    expect(lastAttemptAt(t)).toBe('2024-05-02T10:05:00')
    expect(lastAttemptAt(task({ id: 't2', updatedAt: '2024-05-02T11:00:00' }))).toBe('2024-05-02T11:00:00')
  })
})

describe('markdown export', () => {
  it('includes title, transcript, comments and the current note', () => {
    const detail: EntryDetail = {
      entry: fullEntry({ title: '一条测试收藏' }),
      creator: creator({ id: 'c1', name: '小Lin说' }),
      categories: [category({ id: 't1', name: '商业观察' })],
      tasks: [],
      conversations: [],
    }
    const md = buildEntryMarkdown(detail, { note: '我的新笔记' }, '2024-05-03T10:00:00')
    expect(md).toContain('# 一条测试收藏')
    expect(md).toContain('## 文字稿')
    expect(md).toContain('语音转写 · 硅基流动 SenseVoice')
    expect(md).toContain('这是文字稿正文第一段。')
    expect(md).toContain('## 热门评论')
    expect(md).toContain('按点赞数排序')
    expect(md).toContain('1. 很棒的评论')
    expect(md).toContain('## 我的笔记')
    expect(md).toContain('我的新笔记')
    expect(md).not.toContain('原有笔记')
    expect(md).toContain('https://www.douyin.com/video/1')
  })

  it('does not invent timestamps for paragraphs without startSeconds', () => {
    const detail: EntryDetail = {
      entry: fullEntry({
        transcript: {
          id: 'tr',
          text: '只有一段',
          paragraphs: [{ text: '只有一段' }],
          source: 'speech-transcription',
          providerLabel: '提供方',
          createdAt: '2024-05-02T10:00:00',
          version: 1,
          state: 'ready',
        },
        note: '',
      }),
      categories: [],
      tasks: [],
      conversations: [],
    }
    const md = buildEntryMarkdown(detail, {}, '2024-05-03T10:00:00')
    expect(md).toContain('只有一段')
    expect(md).not.toContain('**00:')
    expect(md).toContain('（还没有笔记）')
  })
})

// ---------------------------------------------------------------------------
// Render smoke tests
// ---------------------------------------------------------------------------

describe('BoardPage smoke', () => {
  beforeEach(() => {
    try {
      sessionStorage.clear()
      localStorage.clear()
    } catch {
      // ignore
    }
  })
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('renders the empty library state with its call to action', async () => {
    const api = fakeApi(makeSnapshot())
    render(<BoardPage api={api} ctx={{} as unknown as ClientContext} />)
    await screen.findByText('收藏看板')
    await screen.findByText('把收藏变成能读、能搜、能用的资料库')
    expect(screen.getByRole('button', { name: /添加第一条收藏/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /全部收藏/ })).toBeTruthy()
    expect(screen.getByText('未归类')).toBeTruthy()
    expect(api.snapshot).toHaveBeenCalled()
  })

  it('renders cards with suggestion state and opens the reading panel', async () => {
    const summary = entry({
      id: 'e1',
      title: '一条测试收藏',
      durationSeconds: 465,
      categoryIds: ['t1'],
      creatorId: 'c1',
      suggestion: suggestion({ status: 'ready' }),
    })
    const snap = makeSnapshot({
      entries: [summary],
      creators: [creator({ id: 'c1', name: '小Lin说' })],
      categories: [category({ id: 't1', name: '商业观察' })],
      counts: {
        all: 1,
        uncategorized: 0,
        byChannel: { douyin: 1 },
        byCreator: { c1: 1 },
        byCategory: { t1: 1 },
      byTag: {},
      tagged: 0,
      tagAssignments: 0,
        ready: 1,
        processing: 0,
        incomplete: 0,
      },
    })
    const detail: EntryDetail = {
      entry: fullEntry(),
      creator: creator({ id: 'c1', name: '小Lin说' }),
      categories: [category({ id: 't1', name: '商业观察' })],
      tasks: [],
      conversations: [],
    }
    const api = fakeApi(snap, detail)
    render(<BoardPage api={api} ctx={{} as unknown as ClientContext} />)
    await screen.findByText('收藏看板')
    await screen.findByText('一条测试收藏')
    expect(document.querySelector('.mcb-brand .mcb-brandmark')).not.toBeNull()
    expect(document.querySelector('.mcb-search-kbd')?.textContent).toBe('⌘ K')
    expect(document.querySelector('.mcb-card .mcb-cover-duration')?.textContent).toBe('07:45')
    expect(screen.getByText('建议主题：商业观察')).toBeTruthy()
    expect(screen.getByText('文字稿就绪')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '打开收藏：一条测试收藏' }))
    await screen.findByRole('button', { name: /让 DSH 分析/ })
    await waitFor(() => expect(screen.getByText('这是文字稿正文第一段。')).toBeTruthy())
    // source label + automatic-transcription warning are shown, timestamps are not invented
    expect(screen.getByText(/语音转写 · 硅基流动 SenseVoice/)).toBeTruthy()
    expect(screen.getByText('由语音自动转写，可能存在错字。')).toBeTruthy()
    expect(screen.queryByText('00:00')).toBeNull()

    // close via Escape → panel disappears
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('button', { name: /让 DSH 分析/ })).toBeNull())
  })

  it('classifies a filter miss as its own empty state', async () => {
    const snap = makeSnapshot({
      entries: [entry({ id: 'e1', title: '未加星的收藏', starred: false })],
      counts: { all: 1, uncategorized: 1, byChannel: { douyin: 1 }, byCreator: {}, byCategory: {},
      byTag: {},
      tagged: 0,
      tagAssignments: 0, ready: 1, processing: 0, incomplete: 0 },
    })
    try {
      sessionStorage.setItem('mcb.v1.filters', JSON.stringify({ starred: true }))
    } catch {
      // ignore
    }
    render(<BoardPage api={fakeApi(snap)} ctx={{} as unknown as ClientContext} />)
    await screen.findByText('没有符合筛选条件的内容')
    expect(screen.getByRole('button', { name: '清除筛选' })).toBeTruthy()
  })

  it('explains a failed video-info step in the reading panel and can retry only that part', async () => {
    const failedInfo: TaskStep = {
      key: 'fetch-info',
      label: '读取视频信息',
      state: 'failed',
      attempts: 1,
      error: {
        category: 'unsupported',
        message: '这个分享链接指向的是博主主页，不是单条视频。',
        hint: '请在抖音打开想收藏的那条视频，用该视频的「分享」复制链接后再添加。',
        retryable: false,
        nextAction: 'add-content',
        at: '2024-05-02T10:01:00',
      },
    }
    const failedTask = task({ id: 'task1', state: 'failed', steps: [failedInfo] })
    const summary = entry({
      id: 'e1',
      title: '待识别视频',
      status: { info: 'failed', transcript: 'failed', comments: 'unsupported' },
    })
    const detail: EntryDetail = {
      entry: fullEntry({
        id: 'e1',
        title: '待识别视频',
        status: { info: 'failed', transcript: 'failed', comments: 'unsupported' },
        transcript: undefined,
        commentSnapshots: [],
      }),
      categories: [],
      tasks: [failedTask],
      conversations: [],
    }
    const snap = makeSnapshot({
      entries: [summary],
      tasks: [failedTask],
      counts: { all: 1, uncategorized: 1, byChannel: { douyin: 1 }, byCreator: {}, byCategory: {},
      byTag: {},
      tagged: 0,
      tagAssignments: 0, ready: 0, processing: 0, incomplete: 1 },
    })
    const api = fakeApi(snap, detail)
    render(<BoardPage api={api} ctx={{} as unknown as ClientContext} />)
    await screen.findByText('收藏看板')
    await screen.findByText('信息获取失败')
    fireEvent.click(screen.getByRole('button', { name: '打开收藏：待识别视频' }))
    await screen.findByText('视频信息没有读取成功')
    expect(screen.getAllByText(/这个分享链接指向的是博主主页/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/用该视频的「分享」复制链接后再添加/).length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: '重新获取视频信息' }))
    await waitFor(() => expect(api.refreshEntry).toHaveBeenCalledWith({ id: 'e1', parts: ['info'] }))
  })
})

describe('Settings / tasks / add-content smoke', () => {
  beforeEach(() => {
    try {
      sessionStorage.clear()
      localStorage.clear()
    } catch {
      // ignore
    }
  })
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('opens settings, shows the health summary and switches groups', async () => {
    const snap = makeSnapshot({
      settings: {
        autoSuggest: true,
        autoTag: true,
        autoPresentation: true,
        suggestionModel: { mode: 'follow-default' },
        transcription: {
          providers: [
            {
              id: 'siliconflow',
              kind: 'siliconflow',
              label: '硅基流动 SenseVoice',
              enabled: true,
              baseUrl: 'https://api.siliconflow.cn/v1/audio/transcriptions',
              model: 'FunAudioLLM/SenseVoiceSmall',
              credentialRef: 'MEDIA_COLLECTION_BOARD_SILICONFLOW',
            },
          ],
        },
        collection: {},
        tempMedia: { autoCleanup: true },
      },
      health: {
        checkedAt: '2024-05-02T10:00:00',
        items: [
          { id: 'ffmpeg', label: 'ffmpeg', status: 'needs-action', message: '没有找到 ffmpeg。', action: 'settings-environment', command: 'brew install ffmpeg' },
          { id: 'temp', label: '临时目录', status: 'ok', message: '可写' },
        ],
        ffmpeg: { status: 'missing' },
        tempDir: { status: 'ok', path: '/tmp/mcb' },
        builtinDouyin: { status: 'ok', message: '内置链路可用', lastCheckedAt: '2024-05-02T10:00:00' },
        transcription: [
          {
            id: 'siliconflow',
            label: '硅基流动 SenseVoice',
            kind: 'siliconflow',
            configured: true,
            status: 'ready',
            credentialResolvable: true,
          },
        ],
        model: { status: 'ready', defaultLabel: 'DSH 默认模型' },
        leftoverCount: 0,
      },
      capabilities: [
        {
          platform: 'douyin',
          label: '抖音',
          providerId: 'builtin-douyin',
          providerLabel: '内置解析',
          lines: [
            { id: 'video-info', label: '单个视频信息', state: 'ready', providerLabel: '内置解析' },
            { id: 'top-comments', label: '热门评论', state: 'unsupported', providerLabel: '当前不可用', reason: '当前没有可用的评论采集能力。' },
          ],
        },
      ],
      models: {
        defaultLabel: 'DSH 默认模型',
        options: [{ provider: 'p1', model: 'm1', label: '模型一', providerLabel: '供应商一' }],
        failures: [],
      },
    })
    const api = fakeApi(snap)
    render(<BoardPage api={api} ctx={{} as unknown as ClientContext} />)
    await screen.findByText('收藏看板')
    fireEvent.click(screen.getByRole('button', { name: '设置' }))
    await screen.findByRole('heading', { level: 1, name: '设置' })
    const summary = screen.getByTestId('health-summary')
    expect(summary.textContent).toContain('内置链路可用')
    expect(summary.textContent).toContain('硅基流动 SenseVoice 可用')
    expect(screen.getAllByText(/硅基流动 SenseVoice/).length).toBeGreaterThan(0)
    expect(screen.getByText(/当前没有可用的评论采集能力/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '模型与智能' }))
    await screen.findByText('智能分析由 DSH 原生对话提供，模型在对话中选择。')
    expect(screen.getByLabelText('新内容自动归类')).toBeTruthy()
    expect(screen.getByLabelText('文字稿就绪后自动整理 AI 标签')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '数据与临时媒体' }))
    await screen.findByText(/资料库只保存文字稿、评论快照与笔记，不保存视频或音频/)
    fireEvent.click(screen.getByRole('button', { name: '立即清理' }))
    await waitFor(() => expect(api.cleanupTemp).toHaveBeenCalled())

    fireEvent.click(screen.getByRole('button', { name: '运行环境' }))
    await screen.findByText('brew install ffmpeg')
    fireEvent.click(screen.getByRole('button', { name: /返回看板/ }))
    await screen.findByText('收藏看板')
  })

  it('binds a conversation working directory from the data settings', async () => {
    const snap = makeSnapshot()
    const api = fakeApi(snap)
    render(<BoardPage api={api} ctx={{} as unknown as ClientContext} />)
    await screen.findByText('收藏看板')
    fireEvent.click(screen.getByRole('button', { name: '设置' }))
    await screen.findByRole('heading', { level: 1, name: '设置' })
    fireEvent.click(screen.getByRole('button', { name: '数据与临时媒体' }))
    await screen.findByRole('heading', { level: 3, name: '对话工作目录' })
    expect(screen.getByText(/只影响之后新建的对话/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText('对话工作目录路径'), {
      target: { value: '/Users/demo/收藏对话' },
    })
    fireEvent.click(screen.getByRole('button', { name: '绑定此目录' }))
    await waitFor(() => expect(api.bindConversationWorkspace).toHaveBeenCalledWith('/Users/demo/收藏对话'))
    expect(screen.getByText(/已绑定对话工作目录/)).toBeTruthy()
  })

  it('clears an existing conversation working directory from settings', async () => {
    const snap = makeSnapshot()
    snap.settings = {
      ...snap.settings,
      conversationWorkspace: { root: '/Users/demo/收藏对话', boundAt: '2026-12-14T13:00:00.000Z' },
    }
    const api = fakeApi(snap)
    render(<BoardPage api={api} ctx={{} as unknown as ClientContext} />)
    await screen.findByText('收藏看板')
    fireEvent.click(screen.getByRole('button', { name: '设置' }))
    await screen.findByRole('heading', { level: 1, name: '设置' })
    fireEvent.click(screen.getByRole('button', { name: '数据与临时媒体' }))
    await screen.findByRole('heading', { level: 3, name: '对话工作目录' })
    expect(screen.getByText('/Users/demo/收藏对话')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '解除绑定' }))
    await waitFor(() => expect(api.clearConversationWorkspace).toHaveBeenCalled())
    expect(screen.getByText(/已解除绑定/)).toBeTruthy()
  })

  it('renders Tencent provider fields, quota estimate and saves SecretId/SecretKey as one credential bundle', async () => {
    const snap = makeSnapshot({
      settings: {
        autoSuggest: true,
        autoTag: true,
        autoPresentation: true,
        suggestionModel: { mode: 'follow-default' },
        transcription: {
          providers: [
            {
              id: 'tencent-cloud-asr',
              kind: 'tencent-asr',
              label: '腾讯云录音文件识别',
              enabled: true,
              baseUrl: 'https://asr.tencentcloudapi.com',
              model: '16k_zh',
              credentialRef: 'MEDIA_COLLECTION_BOARD_TENCENT_ASR',
              timeoutMs: 600000,
            },
          ],
        },
        collection: {},
        tempMedia: { autoCleanup: true },
      },
      health: {
        checkedAt: '2026-12-18T10:00:00',
        items: [],
        ffmpeg: { status: 'ok' },
        tempDir: { status: 'ok', path: '/tmp/mcb' },
        builtinDouyin: { status: 'ok', message: '内置链路可用' },
        transcription: [
          {
            id: 'tencent-cloud-asr',
            label: '腾讯云录音文件识别',
            kind: 'tencent-asr',
            configured: false,
            status: 'unconfigured',
            credentialRef: 'MEDIA_COLLECTION_BOARD_TENCENT_ASR',
            credentialResolvable: false,
            freeQuotaEstimate: { month: '2026-12', seconds: 5400, freeSeconds: 36000 },
          },
        ],
        model: { status: 'ready', defaultLabel: 'DSH 默认模型' },
        leftoverCount: 0,
      },
      capabilities: [],
      models: { defaultLabel: 'DSH 默认模型', options: [], failures: [] },
    })
    const api = fakeApi(snap)
    const setCredential = vi.fn(async () => ({ credentialRefs: [], health: snap.health }))
    ;(api as unknown as Record<string, unknown>).setCredential = setCredential
    render(<BoardPage api={api} ctx={{} as unknown as ClientContext} />)
    await screen.findByText('收藏看板')
    fireEvent.click(screen.getByRole('button', { name: '设置' }))
    await screen.findByRole('heading', { level: 1, name: '设置' })
    const engine = screen.getByLabelText('腾讯云识别引擎') as HTMLSelectElement
    expect(engine.value).toBe('16k_zh')
    expect(Array.from(engine.options).map((option) => option.value)).toEqual(['16k_zh', '16k_zh-PY'])
    expect(screen.getByText(/自动热词已内置/)).toBeTruthy()
    expect(screen.getByTestId('tencent-quota-estimate').textContent).toContain('1.5 / 10')

    fireEvent.change(screen.getByLabelText('为 腾讯云录音文件识别 设置腾讯云 SecretId'), {
      target: { value: ' AKIDtest ' },
    })
    fireEvent.change(screen.getByLabelText('为 腾讯云录音文件识别 设置腾讯云 SecretKey'), {
      target: { value: ' secret-value ' },
    })
    fireEvent.click(screen.getByRole('button', { name: '保存腾讯云密钥' }))
    await waitFor(() =>
      expect(setCredential).toHaveBeenCalledWith({
        ref: 'MEDIA_COLLECTION_BOARD_TENCENT_ASR',
        value: JSON.stringify({ secretId: 'AKIDtest', secretKey: 'secret-value' }),
      }),
    )
    // Save confirmation never echoes the secret value.
    await screen.findByText(/已把腾讯云 SecretId \/ SecretKey 保存到/)
    expect(screen.queryByDisplayValue('secret-value')).toBeNull()
  })

  it('creates new custom transcription providers with a valid DSH credential ref', async () => {
    const api = fakeApi(makeSnapshot())
    render(<BoardPage api={api} ctx={{} as unknown as ClientContext} />)
    await screen.findByText('收藏看板')
    fireEvent.click(screen.getByRole('button', { name: '设置' }))
    await screen.findByRole('heading', { level: 1, name: '设置' })
    fireEvent.click(screen.getByRole('button', { name: '+ 添加自定义转写服务' }))
    const input = screen.getByLabelText('凭据引用名（非密钥本身）') as HTMLInputElement
    expect(input.value).toMatch(/^MEDIA_COLLECTION_BOARD_CUSTOM_[A-Z0-9]+$/)
    fireEvent.click(screen.getByRole('button', { name: '保存服务配置' }))
    await waitFor(() => expect(api.updateSettings).toHaveBeenCalled())
    const call = (api.updateSettings as unknown as { mock: { calls: unknown[][] } }).mock.calls[0]![0] as {
      patch: { transcription: { providers: { credentialRef: string }[] } }
    }
    expect(call.patch.transcription.providers[0]!.credentialRef).toBe(input.value)
  })

  it('shows task failure reasons and retries only the failed step', async () => {
    const failedTask: TaskRecord = {
      id: 'task1',
      entryId: 'e1',
      kind: 'import',
      state: 'failed',
      createdAt: '2024-05-02T10:00:00',
      updatedAt: '2024-05-02T10:05:00',
      steps: [
        { key: 'fetch-info', label: '读取视频信息', state: 'done', attempts: 1, finishedAt: '2024-05-02T10:01:00' },
        {
          key: 'transcribe',
          label: '获取文字稿',
          state: 'failed',
          attempts: 2,
          startedAt: '2024-05-02T10:02:00',
          finishedAt: '2024-05-02T10:05:00',
          error: {
            category: 'provider-unavailable',
            message: '语音转写暂时不可用，尚未生成文字稿。',
            hint: '去检查转写设置后再重试。',
            retryable: true,
            nextAction: 'settings-transcription',
            at: '2024-05-02T10:05:00',
          },
        },
      ],
    }
    const snap = makeSnapshot({
      entries: [entry({ id: 'e1', title: '一条失败的任务收藏' })],
      tasks: [failedTask],
      counts: { all: 1, uncategorized: 1, byChannel: { douyin: 1 }, byCreator: {}, byCategory: {},
      byTag: {},
      tagged: 0,
      tagAssignments: 0, ready: 1, processing: 0, incomplete: 0 },
    })
    const api = fakeApi(snap)
    api.retryTaskStep = vi.fn(async () => ({ task: failedTask }))
    render(<BoardPage api={api} ctx={{} as unknown as ClientContext} />)
    await screen.findByText('一条失败的任务收藏')
    fireEvent.click(screen.getByRole('button', { name: '任务 0' }))
    await screen.findByText('语音转写暂时不可用，尚未生成文字稿。')
    expect(screen.getByText(/去检查转写设置后再重试/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '重试' }))
    await waitFor(() => expect(api.retryTaskStep).toHaveBeenCalledWith({ taskId: 'task1', step: 'transcribe' }))
  })

  it('previews a pasted link, confirms with candidate.url and closes with a result notice', async () => {
    const api = fakeApi(makeSnapshot())
    api.previewImport = vi.fn(async (): Promise<PreviewImportResponse> => ({
      candidates: [
        {
          url: 'https://www.douyin.com/video/123',
          kind: 'video',
          platform: 'douyin',
          videoId: '123',
          alreadySaved: false,
          title: '测试视频标题',
          authorName: '测试博主',
          previewState: 'resolved',
          canSaveOnly: true,
          capabilities: { transcript: true, comments: false },
        },
        {
          url: 'https://www.douyin.com/user/abc',
          kind: 'creator',
          platform: 'douyin',
          alreadySaved: false,
          previewState: 'unavailable',
          reason: '当前还不能读取博主主页视频列表。可以先粘贴单条视频链接收藏；配置采集服务后再试。',
          canSaveOnly: false,
          capabilities: { transcript: true, comments: false },
        },
      ],
      needsChoice: true,
    }))
    api.confirmImport = vi.fn(async () => ({ entries: [], createdIds: ['ent-new'], existingIds: [], taskIds: ['task-new'] }))
    render(<BoardPage api={api} ctx={{} as unknown as ClientContext} />)
    await screen.findByText('收藏看板')
    fireEvent.click(screen.getByRole('button', { name: '添加内容' }))
    const textarea = (await screen.findByLabelText('粘贴分享文案或链接')) as HTMLTextAreaElement
    expect(document.querySelector('.mcb-modal-eyebrow')?.textContent).toContain('ADD TO LIBRARY')
    expect(document.querySelector('.mcb-add-steps')?.textContent).toContain('01 粘贴')
    // the optional note field appears only once there is a preview to confirm
    expect(document.querySelector('.mcb-add-note')).toBeNull()
    fireEvent.change(textarea, { target: { value: '复制打开抖音 https://v.douyin.com/abc/ 看看' } })
    fireEvent.click(screen.getByRole('button', { name: /识别链接/ }))
    await screen.findByText('测试视频标题')
    expect(screen.getAllByText(/当前还不能读取博主主页视频列表/).length).toBeGreaterThan(0)
    // multiple candidates → nothing preselected
    const confirmButton = screen.getByRole('button', { name: '收藏所选（0 条）' }) as HTMLButtonElement
    expect(confirmButton.disabled).toBe(true)
    fireEvent.click(screen.getByLabelText('选择 测试视频标题'))
    const singleButton = screen.getByRole('button', { name: '收藏这条' }) as HTMLButtonElement
    expect(singleButton.disabled).toBe(false)
    fireEvent.click(singleButton)
    await waitFor(() => expect(api.confirmImport).toHaveBeenCalled())
    const arg = (api.confirmImport as unknown as { mock: { calls: unknown[][] } }).mock.calls[0][0] as {
      picks: { url: string; kind: string }[]
      requestId: string
    }
    expect(arg.picks).toHaveLength(1)
    expect(arg.picks[0].url).toBe('https://www.douyin.com/video/123')
    expect(typeof arg.requestId).toBe('string')
    expect(arg.requestId.length).toBeGreaterThan(3)
    const toastText = await screen.findByText('已收藏，正在生成文字稿与评论')
    const island = toastText.closest('.mcb-island')
    expect(island).not.toBeNull()
    expect(island?.closest('.mcb-main')).not.toBeNull()
    expect(island?.getAttribute('role')).toBe('status')
    fireEvent.click(screen.getByRole('button', { name: '关闭提示' }))
    await waitFor(() => expect(screen.queryByText('已收藏，正在生成文字稿与评论')).toBeNull())
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('shows inline error for unrecognized input and keeps the text', async () => {
    const api = fakeApi(makeSnapshot())
    api.previewImport = vi.fn(async () => ({ candidates: [], needsChoice: false, message: '没有在输入里找到链接。' }))
    render(<BoardPage api={api} ctx={{} as unknown as ClientContext} />)
    await screen.findByText('收藏看板')
    fireEvent.click(screen.getByRole('button', { name: '添加内容' }))
    const textarea = (await screen.findByLabelText('粘贴分享文案或链接')) as HTMLTextAreaElement
    fireEvent.change(textarea, { target: { value: '只是一段没有链接的话' } })
    fireEvent.click(screen.getByRole('button', { name: /识别链接/ }))
    await screen.findByText('没有在输入里找到链接。')
    expect((screen.getByLabelText('粘贴分享文案或链接') as HTMLTextAreaElement).value).toBe('只是一段没有链接的话')
  })
})

describe('layered title presentation UI', () => {
  beforeEach(() => {
    try {
      sessionStorage.clear()
      localStorage.clear()
    } catch {
      // ignore
    }
  })
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  const longCaption =
    '如何搭建 AI 一人公司 上一条讲了 AI 一人公司能干什么，这条讲它是怎么做出来的，分三块。一、怎么做的：就调整了两处。上下文，从给 AI 一个知识库，变成让它读我的全部信息；思路，从我用 AI 干活，变成我雇 AI 干活。 #AI一人公司 #AI员工 #Claude #工作流'
  const presentation = {
    id: 'pres_1',
    entryId: 'e1',
    sourceFingerprint: titleFingerprint(longCaption),
    status: 'ready' as const,
    createdAt: '2026-12-15T12:00:00.000Z',
    headline: '如何搭建 AI 一人公司',
    summary: '作者讲自己把上下文扩到全部信息、把做事方式改成雇 AI 跑工作流。',
    provider: 'dsh',
    model: 'dsh-default',
    modelLabel: 'DSH 默认测试模型',
    generatedAt: '2026-12-15T12:00:08.000Z',
  }

  it('shows the short title, summary and folded original caption, and can re-extract', async () => {
    const summary = entry({
      id: 'e1',
      title: longCaption,
      presentation,
      creatorId: 'c1',
      categoryIds: [],
    })
    const detail: EntryDetail = {
      entry: fullEntry({ id: 'e1', title: longCaption, presentation, categoryIds: [], categorySource: 'uncategorized' }),
      creator: creator({ id: 'c1', name: '中本葱' }),
      categories: [],
      tasks: [],
      conversations: [],
    }
    const snap = makeSnapshot({
      entries: [summary],
      creators: [creator({ id: 'c1', name: '中本葱' })],
      counts: { all: 1, uncategorized: 1, byChannel: { douyin: 1 }, byCreator: { c1: 1 }, byCategory: {},
      byTag: {},
      tagged: 0,
      tagAssignments: 0, ready: 1, processing: 0, incomplete: 0 },
    })
    const api = fakeApi(snap, detail)
    render(<BoardPage api={api} ctx={{} as unknown as ClientContext} />)
    await screen.findByText('收藏看板')
    const openButton = await screen.findByRole('button', { name: '打开收藏：如何搭建 AI 一人公司' })
    expect(screen.queryByText(/上一条讲了/)).toBeNull()
    fireEvent.click(openButton)
    await screen.findByRole('button', { name: /让 DSH 分析/ })
    expect(screen.getAllByText('如何搭建 AI 一人公司').length).toBeGreaterThan(0)
    expect(screen.getByText('作者讲自己把上下文扩到全部信息、把做事方式改成雇 AI 跑工作流。')).toBeTruthy()
    expect(screen.getByText('AI 提炼')).toBeTruthy()
    expect(screen.getByText(/基于原始文案/)).toBeTruthy()
    expect(screen.queryByTestId('original-caption')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /原始文案/ }))
    const raw = await screen.findByTestId('original-caption')
    expect(raw.textContent).toBe(longCaption)
    expect(screen.getByText(/上一条讲了/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '重新提炼' }))
    await waitFor(() => expect(api.regeneratePresentation).toHaveBeenCalledWith('e1'))
  })

  it('offers the long-caption automatic extraction toggle in settings', async () => {
    const api = fakeApi(makeSnapshot())
    render(<BoardPage api={api} ctx={{} as unknown as ClientContext} />)
    await screen.findByText('收藏看板')
    fireEvent.click(screen.getByRole('button', { name: '设置' }))
    await screen.findByRole('heading', { level: 1, name: '设置' })
    fireEvent.click(screen.getByRole('button', { name: '模型与智能' }))
    await screen.findByText(/长文案自动提炼短标题与摘要/)
    const toggle = screen.getByLabelText('长文案自动提炼短标题与摘要') as HTMLInputElement
    expect(toggle.checked).toBe(true)
    fireEvent.click(toggle)
    await waitFor(() =>
      expect(api.updateSettings).toHaveBeenCalledWith({
        patch: {
          autoSuggest: true,
          autoTag: true,
          autoPresentation: false,
          suggestionModel: { mode: 'follow-default' },
        },
      }),
    )
  })
})

describe('client entry registration', () => {
  it('registers sidebar, main and the conversation header return entry through ctx.effect', () => {
    const registered: { slot: string; options: Record<string, unknown>; component: unknown }[] = []
    const localeCalls: { ns: string; locales: Record<string, Record<string, string>> }[] = []
    const effects: string[] = []
    const disposers: (() => void)[] = []
    const ctx = {
      slots: {
        inject: (_slot: string, callback: () => unknown) => {
          const value = callback()
          const dispose = typeof value === 'function' ? (value as () => void) : () => {}
          disposers.push(dispose)
          return dispose
        },
        register: (options: Record<string, unknown>, component: unknown) => {
          registered.push({ slot: String(options.name), options, component })
          return () => {}
        },
      },
      locale: {
        register: (ns: string, locales: Record<string, Record<string, string>>) => {
          localeCalls.push({ ns, locales })
          return () => {}
        },
        bind: (_ns: string) => (key: string) => (key === 'nav' ? '收藏看板' : key),
      },
      connection: { rpc: { call: async () => ({ ok: true, value: {} }) } },
      effect: (callback: () => unknown, label?: string) => {
        effects.push(label ?? '')
        const value = callback()
        const dispose = typeof value === 'function' ? (value as () => void) : () => {}
        disposers.push(dispose)
        return dispose
      },
    } as unknown as ClientContext

    apply(ctx)

    expect(registered.map((entry) => entry.slot)).toEqual([
      'sidebar.panellist',
      'main',
      'conversation.session.header.utilities',
    ])
    const sidebar = registered[0]
    expect(sidebar.options).toMatchObject({ name: 'sidebar.panellist', id: PANEL_ID, order: 40 })
    expect(typeof sidebar.options.label).toBe('function')
    expect((sidebar.options.label as () => string)()).toBe('收藏看板')
    expect(registered[1].options).toMatchObject({ name: 'main', key: PANEL_ID })
    expect(registered[2].options).toMatchObject({
      name: 'conversation.session.header.utilities',
      id: 'media-collection-return',
      order: 20,
    })
    expect(typeof registered[2].component).toBe('function')
    expect(localeCalls[0].ns).toBe('media-collection-board')
    expect(localeCalls[0].locales.zh.nav).toBe('收藏看板')
    expect(localeCalls[0].locales.en).toBeTruthy()
    expect(effects.length).toBeGreaterThanOrEqual(4)
    // disposing every effect must not throw
    for (const dispose of disposers) dispose()
  })
})

describe('category contrast contract', () => {
  it('uses the pen-derived on-accent foreground for filled primary and danger buttons', () => {
    for (const [selector, foreground] of [
      ['.mcb-btn-primary', '--mcb-on-accent'],
      ['.mcb-btn-danger', '--mcb-on-danger'],
    ] as const) {
      const rules = MCB_CSS.split('\n').filter((line) => line.startsWith(selector + ' {'))
      expect(rules.some((rule) => rule.includes(`color: var(${foreground})`)), selector + ' uses palette foreground').toBe(true)
      expect(rules.every((rule) => !/color:\s*(?:#fff(?:fff)?|white)\b/i.test(rule))).toBe(true)
    }
  })
})

describe('dynamic island toast contract', () => {
  it('floats the transient notice over the main area with contrast-safe inversion and an entrance motion', () => {
    const wrap = MCB_CSS.split('\n').find((line) => line.startsWith('.mcb-island-wrap {'))
    expect(wrap).toBeTruthy()
    expect(wrap).toContain('position: absolute')
    expect(wrap).toContain('left: 50%')
    expect(wrap).toContain('transform: translateX(-50%)')
    const island = MCB_CSS.split('\n').find((line) => line.startsWith('.mcb-island {'))
    expect(island).toContain('background: var(--dsw-alias-label-primary)')
    expect(island).toContain('color: var(--dsw-alias-bg-base)')
    expect(island).toContain('border-radius: 999px')
    expect(MCB_CSS).toContain('@keyframes mcb-island-in')
    expect(MCB_CSS).toContain('animation: mcb-island-in')
  })
})

describe('editorial UI redesign contract', () => {
  it('reproduces the pen palette and geometry, with dark-mode tokens and a scrolling reading body', () => {
    expect(MCB_CSS).toContain('--mcb-panel: #FAFAF7;')
    expect(MCB_CSS).toContain('--mcb-sidebar: #EDF0E9;')
    expect(MCB_CSS).toContain('--mcb-accent: #1C5B4F;')
    expect(MCB_CSS).toContain('--mcb-accent-soft: #E3EFEA;')
    expect(MCB_CSS).toContain('body[data-ds-dark-theme] .mcb-page')
    expect(MCB_CSS).toContain('--mcb-font-display:')
    expect(MCB_CSS).toContain('.mcb-brandmark')
    expect(MCB_CSS).toContain('.mcb-detail-title')
    expect(MCB_CSS).toContain('@media (max-width: 1779px)')
    expect(MCB_CSS).toContain('@media (min-width: 1480px) and (max-width: 1779px)')
    expect(MCB_CSS).toContain('@media (max-width: 920px)')
    expect(MCB_CSS).toContain('@media (max-width: 640px)')
    expect(MCB_CSS).toContain('.mcb-detail-body { flex: 1 1 auto; min-height: 0; overflow-y: auto;')
    expect(MCB_CSS).toContain('.mcb-tabpanel { flex: none;')
    expect(MCB_CSS).toContain('font-size: 16px;')
    expect(MCB_CSS).toContain('width: 486px;')
  })
})

// ---------------------------------------------------------------------------
// v0.3: sidebar collapse, global tags and direct category move
// ---------------------------------------------------------------------------

describe('v0.3 sidebar, tags and move-to-category UI', () => {
  beforeEach(() => {
    try {
      sessionStorage.clear()
      localStorage.clear()
    } catch {
      // ignore
    }
  })
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  const tag = (id: string, name: string): Tag => ({
    id,
    name,
    key: name.replace(/\s+/g, '').toLowerCase(),
    createdAt: '2024-01-01T00:00:00',
    updatedAt: '2024-01-01T00:00:00',
  })

  it('collapses the whole directory to one topbar button, persists it and expands again', async () => {
    const storage = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        storage.set(key, String(value))
      },
      removeItem: (key: string) => {
        storage.delete(key)
      },
      clear: () => storage.clear(),
    })
    const api = fakeApi(makeSnapshot())
    const first = render(<BoardPage api={api} ctx={{} as unknown as ClientContext} />)
    await screen.findByText('把收藏变成能读、能搜、能用的资料库')
    const collapse = screen.getByRole('button', { name: '收起目录' })
    fireEvent.click(collapse)
    const expand = screen.getByRole('button', { name: '展开目录' })
    expect(expand.getAttribute('aria-expanded')).toBe('false')
    expect(document.querySelector('.mcb-main')?.getAttribute('data-nav-collapsed')).toBe('true')
    // There is no separate full-height rail control; expanding is a single button.
    expect(screen.queryByRole('button', { name: '收起目录' })).toBeNull()
    first.unmount()
    render(<BoardPage api={fakeApi(makeSnapshot())} ctx={{} as unknown as ClientContext} />)
    await screen.findByText('把收藏变成能读、能搜、能用的资料库')
    const persisted = screen.getByRole('button', { name: '展开目录' })
    fireEvent.click(persisted)
    expect(screen.getByRole('button', { name: '收起目录' }).getAttribute('aria-expanded')).toBe('true')
    expect(document.querySelector('.mcb-main')?.getAttribute('data-nav-collapsed')).toBe('false')
  })

  it('opens the tag center, shows the distribution and filters the list by a tag', async () => {
    const ai = tag('tag-ai', 'AI工具')
    const open = tag('tag-open', '开源')
    const entries = [
      entry({
        id: 'e1',
        title: 'AI 一条',
        categoryIds: ['t1'],
        creatorId: 'c1',
        tags: [{ tagId: ai.id, origins: ['ai'] }],
      }),
      entry({
        id: 'e2',
        title: '开源一条',
        categoryIds: ['t1'],
        creatorId: 'c1',
        tags: [{ tagId: open.id, origins: ['caption'] }],
      }),
    ]
    const snap = makeSnapshot({
      entries,
      creators: [creator({ id: 'c1', name: '小Lin说' })],
      categories: [category({ id: 't1', name: '商业观察' })],
      tags: [ai, open],
      counts: {
        all: 2,
        uncategorized: 0,
        byChannel: { douyin: 2 },
        byCreator: { c1: 2 },
        byCategory: { t1: 2 },
        byTag: { [ai.id]: 1, [open.id]: 1 },
        tagged: 2,
        tagAssignments: 2,
        ready: 2,
        processing: 0,
        incomplete: 0,
      },
    })
    render(<BoardPage api={fakeApi(snap)} ctx={{} as unknown as ClientContext} />)
    await screen.findByText('AI 一条')
    fireEvent.click(screen.getByRole('button', { name: '标签中心' }))
    const ring = await screen.findByRole('img', { name: /共 2 次标签关联/ })
    expect(ring).toBeTruthy()
    expect(screen.getByText('覆盖 2 / 2')).toBeTruthy()
    const aiButtons = screen.getAllByRole('button').filter((button) => button.textContent?.includes('AI工具'))
    expect(aiButtons.length).toBeGreaterThan(0)
    const vocabButton = aiButtons.find((button) => button.className.includes('mcb-tagvocab-item'))
    expect(vocabButton).toBeTruthy()
    fireEvent.click(vocabButton as HTMLElement)
    await waitFor(() => {
      expect(screen.queryByText('开源一条')).toBeNull()
      expect(screen.getByText('AI 一条')).toBeTruthy()
      expect(screen.getByRole('button', { name: /移除标签：AI工具/ })).toBeTruthy()
    })
  })

  it('moves a card to another global category through the direct category button', async () => {
    const entries = [
      entry({ id: 'e1', title: '一条测试收藏', categoryIds: [], categorySource: 'uncategorized', creatorId: 'c1' }),
    ]
    const snap = makeSnapshot({
      entries,
      creators: [creator({ id: 'c1', name: '小Lin说' })],
      categories: [category({ id: 't1', name: '商业观察' }), category({ id: 't2', name: '内容方法', order: 1 })],
      counts: {
        all: 1,
        uncategorized: 1,
        byChannel: { douyin: 1 },
        byCreator: { c1: 1 },
        byCategory: {},
        byTag: {},
        tagged: 0,
        tagAssignments: 0,
        ready: 1,
        processing: 0,
        incomplete: 0,
      },
    })
    const api = fakeApi(snap)
    render(<BoardPage api={api} ctx={{} as unknown as ClientContext} />)
    await screen.findByText('一条测试收藏')
    fireEvent.click(screen.getByRole('button', { name: /更改分类（当前：未归类）/ }))
    await screen.findByText('选择分类')
    fireEvent.click(screen.getByRole('checkbox', { name: /内容方法/ }))
    fireEvent.click(screen.getByRole('button', { name: '保存（已选 1）' }))
    await waitFor(() => expect(api.updateEntry).toHaveBeenCalledWith({ id: 'e1', patch: { categoryIds: ['t2'] } }))
  })

  it('lets one entry select several categories at once and shows all of them on the card', async () => {
    const summary = entry({
      id: 'e1',
      title: '一条测试收藏',
      categoryIds: ['t1'],
      categorySource: 'manual',
      creatorId: 'c1',
    })
    const snap = makeSnapshot({
      entries: [summary],
      creators: [creator({ id: 'c1', name: '小Lin说' })],
      categories: [
        category({ id: 't1', name: '商业观察' }),
        category({ id: 't2', name: '内容方法', order: 1 }),
        category({ id: 't3', name: '营销案例', order: 2 }),
      ],
      counts: {
        all: 1,
        uncategorized: 0,
        byChannel: { douyin: 1 },
        byCreator: { c1: 1 },
        byCategory: { t1: 1 },
        byTag: {},
        tagged: 0,
        tagAssignments: 0,
        ready: 1,
        processing: 0,
        incomplete: 0,
      },
    })
    const api = fakeApi(snap)
    render(<BoardPage api={api} ctx={{} as unknown as ClientContext} />)
    await screen.findByText('一条测试收藏')
    fireEvent.click(screen.getByRole('button', { name: /更改分类（当前：商业观察）/ }))
    await screen.findByText('选择分类')
    expect(screen.getByRole('checkbox', { name: /商业观察/ }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByRole('checkbox', { name: /内容方法/ }).getAttribute('aria-checked')).toBe('false')
    fireEvent.click(screen.getByRole('checkbox', { name: /内容方法/ }))
    fireEvent.click(screen.getByRole('button', { name: '保存（已选 2）' }))
    await waitFor(() =>
      expect(api.updateEntry).toHaveBeenCalledWith({ id: 'e1', patch: { categoryIds: ['t1', 't2'] } }),
    )
  })

  it('shows several categories together and can clear them all to 未归类', async () => {
    const summary = entry({
      id: 'e1',
      title: '双分类收藏',
      categoryIds: ['t1', 't2'],
      categorySource: 'manual',
      creatorId: 'c1',
    })
    const snap = makeSnapshot({
      entries: [summary],
      creators: [creator({ id: 'c1', name: '小Lin说' })],
      categories: [category({ id: 't1', name: '商业观察' }), category({ id: 't2', name: '内容方法', order: 1 })],
      counts: {
        all: 1,
        uncategorized: 0,
        byChannel: { douyin: 1 },
        byCreator: { c1: 1 },
        byCategory: { t1: 1, t2: 1 },
        byTag: {},
        tagged: 0,
        tagAssignments: 0,
        ready: 1,
        processing: 0,
        incomplete: 0,
      },
    })
    const api = fakeApi(snap)
    render(<BoardPage api={api} ctx={{} as unknown as ClientContext} />)
    await screen.findByText('双分类收藏')
    fireEvent.click(screen.getByRole('button', { name: /更改分类（当前：商业观察、内容方法）/ }))
    await screen.findByText('选择分类')
    expect(screen.getByRole('checkbox', { name: /商业观察/ }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByRole('checkbox', { name: /内容方法/ }).getAttribute('aria-checked')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: /未归类（不选任何分类）/ }))
    fireEvent.click(screen.getByRole('button', { name: '保存为未归类' }))
    await waitFor(() => expect(api.updateEntry).toHaveBeenCalledWith({ id: 'e1', patch: { categoryIds: [] } }))
  })

  it('shows tags in the reading panel with provenance and removes one for this entry only', async () => {
    const aiTag: Tag = { id: 'tag-ai', name: 'AI工具', key: 'ai工具', createdAt: '2024-01-01T00:00:00', updatedAt: '2024-01-01T00:00:00' }
    const summary = entry({ id: 'e1', title: '一条测试收藏', categoryIds: ['t1'], creatorId: 'c1', tags: [{ tagId: aiTag.id, origins: ['ai'] }] })
    const detailEntry = fullEntry({
      tags: [{ tagId: aiTag.id, origins: [{ kind: 'ai', evidence: '第一段文字', transcriptVersion: 1, modelLabel: '测试模型', generatedAt: '2024-05-02T10:05:00' }], firstAddedAt: '2024-05-02T10:05:00', updatedAt: '2024-05-02T10:05:00' }],
      tagState: { status: 'ready', transcriptVersion: 1, generatedCount: 1, generatedAt: '2024-05-02T10:05:00', modelLabel: '测试模型' },
    })
    const snap = makeSnapshot({
      entries: [summary],
      creators: [creator({ id: 'c1', name: '小Lin说' })],
      categories: [category({ id: 't1', name: '商业观察' })],
      tags: [aiTag],
      counts: { all: 1, uncategorized: 0, byChannel: { douyin: 1 }, byCreator: { c1: 1 }, byCategory: { t1: 1 }, byTag: { [aiTag.id]: 1 }, tagged: 1, tagAssignments: 1, ready: 1, processing: 0, incomplete: 0 },
    })
    const detail: EntryDetail = {
      entry: detailEntry,
      creator: creator({ id: 'c1', name: '小Lin说' }),
      categories: [category({ id: 't1', name: '商业观察' })],
      tasks: [],
      conversations: [],
    }
    const api = fakeApi(snap, detail)
    render(<BoardPage api={api} ctx={{ } as unknown as ClientContext} />)
    await screen.findByText('一条测试收藏')
    fireEvent.click(screen.getByRole('button', { name: '打开收藏：一条测试收藏' }))
    await screen.findByRole('button', { name: /让 DSH 分析/ })
    expect(screen.getByRole('button', { name: '移除标签：AI工具' })).toBeTruthy()
    expect(screen.getByText(/AI 标签基于文字稿 v1/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '移除标签：AI工具' }))
    await waitFor(() => expect(api.removeEntryTag).toHaveBeenCalledWith('e1', 'tag-ai'))
  })

  it('shows the migration report with duplicate groups and allows explicit merge', async () => {
    const entries = [entry({ id: 'e1', title: '迁移后的收藏', categoryIds: ['t1'] })]
    const snap = makeSnapshot({
      entries,
      categories: [category({ id: 't1', name: '商业观察（甲）' }), category({ id: 't2', name: '商业观察（乙）' })],
      counts: {
        all: 1,
        uncategorized: 0,
        byChannel: { douyin: 1 },
        byCreator: {},
        byCategory: { t1: 1 },
        byTag: {},
        tagged: 0,
        tagAssignments: 0,
        ready: 1,
        processing: 0,
        incomplete: 0,
      },
      migration: {
        fromVersion: 1,
        migratedAt: '2024-05-02T10:00:00',
        categoriesMigrated: 2,
        oldUncategorizedCount: 0,
        hashtagsExtracted: 3,
        tagsCreated: 2,
        duplicateGroups: [
          {
            baseName: '商业观察',
            members: [
              { categoryId: 't1', oldCategoryId: 't1', name: '商业观察（甲）', creatorName: '甲', entryCount: 1 },
              { categoryId: 't2', oldCategoryId: 't2', name: '商业观察（乙）', creatorName: '乙', entryCount: 0 },
            ],
          },
        ],
      },
    })
    const api = fakeApi(snap)
    render(<BoardPage api={api} ctx={{} as unknown as ClientContext} />)
    await screen.findByText(/整理结构已升级/)
    fireEvent.click(screen.getByRole('button', { name: '查看迁移详情' }))
    await waitFor(() => expect(screen.getAllByText(/同名分类/).length).toBeGreaterThan(0))
    // Both the sidebar and the migration dialog may show a member name.
    expect(screen.getAllByText('商业观察（甲）').length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: /合并这组同名分类/ })).toBeTruthy()
  })
})
