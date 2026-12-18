import { afterEach, describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { LibraryStore } from '../src/store.js'
import { CollectionService } from '../src/service.js'

const FIXED = '2026-12-15T00:00:00.000Z'
const dirs: string[] = []
afterEach(async () => {
  while (dirs.length > 0) await rm(dirs.pop() as string, { recursive: true, force: true })
})

function v1Entry(id: string, title: string, themeId: string | null, themeSource: string, creatorId: string) {
  return {
    id,
    platform: 'douyin',
    videoId: id.replace('e', '700000000000000000'),
    url: 'https://www.douyin.com/video/' + id,
    canonicalKey: 'video:douyin:' + id,
    title,
    creatorId,
    collectedAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
    themeId,
    themeSource,
    starred: false,
    note: '',
    status: { info: 'ready', transcript: 'ready', comments: 'unsupported' },
    commentSnapshots: [],
    sourceStatus: 'resolved',
    importSource: 'single',
  }
}

function legacyLibrary() {
  return {
    schemaVersion: 1,
    revision: 4,
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-02T00:00:00.000Z',
    entries: [
      v1Entry('e1', '#AI工具 深度复盘', 'thmA', 'manual', 'crA'),
      {
        ...v1Entry('e2', '另一种方法', 'thmB', 'adopted', 'crB'),
      },
      {
        ...v1Entry('e3', '#开源 聊一聊', null, 'unsorted', 'crA'),
        suggestion: {
          id: 'sug1',
          entryId: 'e3',
          transcriptId: 'tr1',
          transcriptVersion: 1,
          createdAt: '2025-01-01T00:05:00.000Z',
          status: 'ready',
          candidate: { kind: 'existing', themeId: 'thmA', themeName: '商业观察' },
          provider: 'p',
          model: 'm',
          modelLabel: 'p/m',
        },
      },
    ],
    creators: [
      { id: 'crA', platform: 'douyin', platformId: 'a', name: '甲', order: 0, createdAt: FIXED, updatedAt: FIXED },
      { id: 'crB', platform: 'douyin', platformId: 'b', name: '乙', order: 1, createdAt: FIXED, updatedAt: FIXED },
    ],
    themes: [
      { id: 'thmA', creatorId: 'crA', name: '商业观察', order: 0, createdAt: FIXED, updatedAt: FIXED },
      { id: 'thmB', creatorId: 'crB', name: '商业观察', order: 0, createdAt: FIXED, updatedAt: FIXED },
    ],
    tasks: [],
    conversations: [
      {
        id: 'conv1',
        sessionId: 'session-1',
        scope: { kind: 'collection', scope: { kind: 'theme', creatorId: 'crA', themeId: 'thmA' } },
        title: '问这份收藏',
        createdAt: FIXED,
        lastOpenedAt: FIXED,
      },
    ],
    settings: { autoSuggest: true, autoPresentation: true, suggestionModel: { mode: 'follow-default' } },
    maintenance: { leftoverCount: 0 },
    completedImports: [],
    warnings: [],
  }
}

async function writeV1(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'mcb-migration-'))
  dirs.push(dir)
  await writeFile(join(dir, 'library.json'), JSON.stringify(legacyLibrary(), null, 2), 'utf8')
  return dir
}

describe('v1 → v2 migration', () => {
  it('keeps each creator theme as a distinct global category, extracts hashtags, and preserves manual unclassified decisions', async () => {
    const dir = await writeV1()
    const store = await LibraryStore.open({ dataDir: dir, now: () => FIXED })
    try {
      const data = store.snapshot()
      expect(data.schemaVersion).toBe(5)
      expect(data.migrationReport).toBeTruthy()
      const report = data.migrationReport!
      expect(report.categoriesMigrated).toBe(2)
      expect(report.oldUncategorizedCount).toBe(1)
      expect(report.hashtagsExtracted).toBe(2)
      expect(report.tagsCreated).toBe(2)
      expect(report.duplicateGroups).toHaveLength(1)
      expect(report.duplicateGroups[0]!.baseName).toBe('商业观察')
      expect(report.duplicateGroups[0]!.members.map((member) => member.name).sort()).toEqual(['商业观察（乙）', '商业观察（甲）'].sort())
      expect(report.backupPath).toBeTruthy()
      expect(existsSync(report.backupPath as string)).toBe(true)
      const backup = JSON.parse(await readFile(report.backupPath as string, 'utf8')) as { schemaVersion: number; themes: unknown[] }
      expect(backup.schemaVersion).toBe(1)
      expect(backup.themes).toHaveLength(2)

      expect(data.categories.map((category) => category.id).sort()).toEqual(['thmA', 'thmB'])
      const categoryById = new Map(data.categories.map((category) => [category.id, category]))
      expect(categoryById.get('thmA')!.name).toBe('商业观察（甲）')
      expect(categoryById.get('thmB')!.name).toBe('商业观察（乙）')
      const entryById = new Map(data.entries.map((entry) => [entry.id, entry]))
      expect(entryById.get('e1')!.categoryIds).toEqual(['thmA'])
      expect(entryById.get('e1')!.categorySource).toBe('manual')
      expect(entryById.get('e2')!.categoryIds).toEqual(['thmB'])
      expect(entryById.get('e2')!.categorySource).toBe('adopted')
      // Historical unclassified entries cannot be distinguished from an
      // explicit "move back"; they are conservatively manual and never
      // re-enter automatic suggestion.
      expect(entryById.get('e3')!.categoryIds).toEqual([])
      expect(entryById.get('e3')!.categorySource).toBe('manual')
      const legacySuggestion = entryById.get('e3')!.suggestion!
      expect(legacySuggestion.status).toBe('stale')
      expect(legacySuggestion.candidate).toMatchObject({ kind: 'existing', categoryId: 'thmA', categoryName: '商业观察（甲）' })
      const legacyLink = data.conversations[0]!
      expect(legacyLink.scope).toEqual({ kind: 'collection', scope: { kind: 'category', categoryId: 'thmA' } })

      const tags = data.tags.map((tag) => tag.name).sort()
      expect(tags).toEqual(['AI工具', '开源'].sort())
      expect(entryById.get('e1')!.tags).toHaveLength(1)
      expect(entryById.get('e1')!.tags![0]!.origins[0]).toMatchObject({ kind: 'caption', rawText: '#AI工具' })
      expect(entryById.get('e3')!.tags).toHaveLength(1)
      expect(data.settings.autoTag).toBe(true)

      const manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8')) as { schemaVersion: number }
      expect(manifest.schemaVersion).toBe(5)
      expect(existsSync(join(dir, 'library.json'))).toBe(false)
      const categories = JSON.parse(await readFile(join(dir, 'catalogs', 'categories.json'), 'utf8')) as {
        categories: { name: string }[]
      }
      expect(categories.categories.map((category) => category.name).sort()).toEqual(['商业观察（乙）', '商业观察（甲）'].sort())
    } finally {
      await store.close()
    }
  })

  it('merges duplicate groups only after an explicit user action and keeps report/counts consistent', async () => {
    const dir = await writeV1()
    const store = await LibraryStore.open({ dataDir: dir, now: () => FIXED })
    const service = new CollectionService(store, { now: () => FIXED })
    try {
      const moved = await service.mergeCategories({ sourceId: 'thmB', targetId: 'thmA' })
      expect(moved.removedCategoryId).toBe('thmB')
      expect(moved.movedEntryIds).toEqual(['e2'])
      expect(store.snapshot().entries.find((entry) => entry.id === 'e2')!.categoryIds).toEqual(['thmA'])
      expect(store.snapshot().categories).toHaveLength(1)
      expect(store.snapshot().migrationReport?.duplicateGroups).toEqual([])
      const renamed = await service.renameCategory({ id: 'thmA', name: '商业观察' })
      expect(renamed.name).toBe('商业观察')
      expect(store.snapshot().categories[0]!.name).toBe('商业观察')
    } finally {
      await store.close()
    }
  })
})
