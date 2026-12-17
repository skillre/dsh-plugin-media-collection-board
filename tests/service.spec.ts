import { afterEach, describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { defaultVideoInfo, importOne, makeTestEnv, waitFor, type TestEnv } from './helpers.js'
import { ServiceError } from '../src/service.js'
import { DouyinCreatorLinkError } from '../src/ingest/douyin.js'
import { fallbackHeadline, titleFingerprint } from '../src/presentation.js'
import type { SuggestionGenerateOptions, SuggestionLlm } from '../src/suggest.js'
import type { CommentSnapshot } from '../src/types.js'

const VIDEO_URL = 'https://www.douyin.com/video/7000000000000000001'

const cleanups: (() => Promise<void>)[] = []
afterEach(async () => {
  while (cleanups.length > 0) await (cleanups.pop() as () => Promise<void>)()
})

async function env(options?: Parameters<typeof makeTestEnv>[0]): Promise<TestEnv> {
  const created = await makeTestEnv(options)
  cleanups.push(created.cleanup)
  return created
}

const LONG_CAPTION =
  '如何搭建 AI 一人公司 上一条讲了 AI 一人公司能干什么，这条讲它是怎么做出来的，分三块。一、怎么做的：就调整了两处。上下文，从给 AI 一个知识库，变成让它读我的全部信息；思路，从我用 AI 干活，变成我雇 AI 干活。 #AI一人公司 #AI员工 #Claude #工作流'

interface PresentationCallLog {
  presentation: string[]
  suggestion: string[]
}

/** Route presentation and category-suggestion prompts to different scripted answers. */
function routedPresentationLlm(answers: Array<string | Error>, log?: PresentationCallLog): SuggestionLlm {
  let index = 0
  return {
    async *stream(options: SuggestionGenerateOptions): AsyncIterable<unknown> {
      const system = options.system ?? ''
      const prompt = options.messages[0]?.content[0]?.text ?? ''
      if (system.includes('内容标签')) {
        yield { type: 'text-delta', index: 0, text: '{"tags":[]}' }
        yield { type: 'finish', reason: { kind: 'stop' } }
        return
      }
      if (system.includes('短标题和摘要')) {
        log?.presentation.push(prompt)
        const answer = answers[Math.min(index, answers.length - 1)]
        index += 1
        if (answer instanceof Error) throw answer
        yield { type: 'text-delta', index: 0, text: answer }
        yield { type: 'finish', reason: { kind: 'stop' } }
        return
      }
      log?.suggestion.push(prompt)
      yield { type: 'text-delta', index: 0, text: JSON.stringify({ kind: 'new', name: '内容方法' }) }
      yield { type: 'finish', reason: { kind: 'stop' } }
    },
  }
}

function presentationAnswer(headline: string, summary: string): string {
  return JSON.stringify({ headline, summary })
}

describe('import → transcript → suggestion', () => {
  it('previews without writing, then saves first and processes the pipeline', async () => {
    const e = await env({ runtime: { llm: routedPresentationLlm([]) } })
    const preview = await e.service.previewImport(`分享文案 https://www.douyin.com/video/7000000000000000001 值得一看`)
    expect(preview.candidates).toHaveLength(1)
    const candidate = preview.candidates[0]!
    expect(candidate).toMatchObject({
      kind: 'video',
      platform: 'douyin',
      videoId: '7000000000000000001',
      previewState: 'resolved',
      title: defaultVideoInfo().title,
      authorName: '测试博主',
      canSaveOnly: true,
    })
    expect(candidate.capabilities).toEqual({ transcript: true, comments: false })
    expect(e.service.data.entries).toHaveLength(0)

    const { entryId, taskId } = await importOne(e, VIDEO_URL, '为什么收藏：因为讲得清楚')
    // Entry exists immediately, before the background work finishes.
    expect(e.service.data.entries).toHaveLength(1)
    expect(e.service.data.entries[0]).toMatchObject({ id: entryId, categoryIds: [], categorySource: 'uncategorized', status: { transcript: 'queued' } })
    expect(e.service.data.entries[0]!.note).toBe('为什么收藏：因为讲得清楚')

    await waitFor(e)
    const data = e.service.data
    const entry = data.entries[0]!
    const task = data.tasks.find((t) => t.id === taskId)!
    expect(task.state).toBe('succeeded')
    expect(Object.fromEntries(task.steps.map((s) => [s.key, s.state]))).toEqual({
      'fetch-info': 'done',
      media: 'done',
      transcribe: 'done',
      tags: 'done',
      comments: 'unavailable',
      suggest: 'done',
    })
    expect(entry.title).toBe(defaultVideoInfo().title)
    expect(entry.creatorId).toBeTruthy()
    expect(entry.status).toEqual({ info: 'ready', transcript: 'ready', comments: 'unsupported' })
    expect(entry.sourceStatus).toBe('resolved')
    expect(entry.transcript?.source).toBe('speech-transcription')
    expect(entry.transcript?.providerLabel).toBe('硅基流动 SenseVoice')
    expect(entry.transcript?.text).toContain('第一段文字')
    expect(entry.transcript?.paragraphs.length).toBeGreaterThanOrEqual(2)
    expect(entry.transcript?.paragraphs.every((p) => p.startSeconds === undefined)).toBe(true)
    expect(entry.suggestion?.status).toBe('adopted')
    expect(entry.suggestion?.candidate).toEqual({ kind: 'new', name: '内容方法' })
    // Default behaviour: the AI category is created and applied immediately.
    expect(entry.categoryIds).toEqual([data.categories[0]!.id])
    expect(entry.categorySource).toBe('adopted')
    expect(data.categories.map((category) => category.name)).toEqual(['内容方法'])

    // Temporary media is gone after the task.
    expect(existsSync(join(e.store.tmpDir, taskId))).toBe(false)
    const stats = await e.runtime.media!.directoryStats(e.store.tmpDir)
    expect(stats.files).toBe(0)
  })

  it('previews a creator-homepage short link as an unavailable creator, never as save-only video', async () => {
    const creatorId = 'MS4wLjABAAAAeAv7ypeNchnHFLFpuSqspLUnS-36Ih-_XoqlWEVCvjo'
    const e = await env({
      runtime: {
        resolveVideo: async () => {
          throw new DouyinCreatorLinkError(creatorId, `https://www.iesdouyin.com/share/user/${creatorId}`)
        },
      },
    })
    const preview = await e.service.previewImport(
      '5- 长按复制此条消息，打开抖音搜索，查看TA的更多作品。 https://v.douyin.com/DkhoWdAPWWc/ 5@3.com :8pm',
    )
    expect(preview.candidates).toHaveLength(1)
    const candidate = preview.candidates[0]!
    expect(candidate).toMatchObject({
      kind: 'creator',
      previewState: 'unavailable',
      canSaveOnly: false,
      creatorIdOnPlatform: creatorId,
      alreadySaved: false,
    })
    expect(candidate.videoId).toBeUndefined()
    expect(candidate.reason).toContain('博主主页')
    expect(candidate.reason).toContain('不是单条视频')
    expect(candidate.reason).toContain('分享')
    expect(e.service.data.entries).toHaveLength(0)
  })

  it('keeps a plain parse failure as a save-only video candidate', async () => {
    const e = await env({
      runtime: {
        resolveVideo: async () => {
          throw new Error('share page changed')
        },
      },
    })
    const preview = await e.service.previewImport('https://v.douyin.com/parseFail/')
    const candidate = preview.candidates[0]!
    expect(candidate.kind).toBe('video')
    expect(candidate.previewState).toBe('link-only')
    expect(candidate.canSaveOnly).toBe(true)
  })

  it('applies an AI-created category immediately and does not rerun it after assignment', async () => {
    const e = await env({ runtime: { llm: routedPresentationLlm([]) } })
    const { entryId } = await importOne(e)
    await waitFor(e)
    const entry = e.service.data.entries[0]!
    const created = e.service.data.categories.find((category) => category.name === '内容方法')!
    expect(created).toBeTruthy()
    expect(entry.categoryIds).toEqual([created.id])
    expect(entry.categorySource).toBe('adopted')
    expect(entry.suggestion?.status).toBe('adopted')
    expect(e.service.data.categories).toHaveLength(1)
    await expect(e.service.regenerateSuggestion({ id: entryId })).rejects.toBeInstanceOf(ServiceError)
    const task = await e.service.refreshEntry({ id: entryId, parts: ['suggest'] })
    await waitFor(e)
    expect(e.service.data.entries[0]!.categoryIds).toEqual([created.id])
    expect(e.service.data.entries[0]!.suggestion?.status).toBe('adopted')
    expect(e.service.data.tasks.find((t) => t.id === task.taskId)?.state).toBe('succeeded')
  })

  it('reuses a suitable existing category instead of creating a duplicate', async () => {
    const e = await env({ runtime: { llm: { async *stream(options) { if ((options.system ?? '').includes('内容标签')) { yield { type: 'text-delta', index: 0, text: '{"tags":[]}' }; yield { type: 'finish', reason: { kind: 'stop' } }; return } yield { type: 'text-delta', index: 0, text: '{"kind":"existing","category":"商业观察"}' }; yield { type: 'finish', reason: { kind: 'stop' } } } } } })
    const existing = await e.service.createCategory({ name: '商业观察' })
    const { entryId } = await importOne(e)
    await waitFor(e)
    const entry = e.service.data.entries[0]!
    expect(entry.categoryIds).toEqual([existing.id])
    expect(entry.categorySource).toBe('adopted')
    expect(entry.suggestion?.candidate).toMatchObject({ kind: 'existing', categoryName: '商业观察', categoryId: existing.id })
    expect(e.service.data.categories).toHaveLength(1)
    expect(entryId).toBeTruthy()
  })

  it('falls back to the caption/title content when transcription is unavailable', async () => {
    const e = await env({
      runtime: {
        llm: routedPresentationLlm([]),
        transcribeAudio: async () => {
          throw new Error('ffmpeg unavailable (fake)')
        },
      },
    })
    const { entryId } = await importOne(e)
    await waitFor(e)
    const entry = e.service.data.entries[0]!
    expect(entry.transcript?.state).not.toBe('ready')
    expect(entry.transcript?.text ?? '').toBe('')
    expect(entry.categoryIds.length).toBeGreaterThan(0)
    expect(entry.categorySource).toBe('adopted')
    expect(entry.suggestion?.basis).toBe('caption')
    expect(e.service.data.categories.map((category) => category.name)).toContain('内容方法')
    expect(entryId).toBeTruthy()
  })

  it('can be turned off, leaving the item uncategorized for manual handling', async () => {
    const e = await env({ runtime: { llm: routedPresentationLlm([]) } })
    await e.service.updateSettings({ patch: { autoSuggest: false } })
    const { entryId } = await importOne(e)
    await waitFor(e)
    const entry = e.service.data.entries.find((item) => item.id === entryId)!
    expect(entry.categoryIds).toEqual([])
    expect(entry.categorySource).toBe('uncategorized')
    expect(e.service.data.categories).toHaveLength(0)
  })

  it('auto-adopts a ready classification left by an older version after startup', async () => {
    const e = await env()
    const { entryId } = await importOne(e)
    await waitFor(e)
    await e.store.mutate((draft) => {
      const entry = draft.entries.find((item) => item.id === entryId)!
      entry.categoryIds = []
      entry.categorySource = 'uncategorized'
      entry.suggestion = {
        id: 'legacy-suggestion',
        entryId,
        transcriptId: entry.transcript?.id ?? '',
        transcriptVersion: entry.transcript?.version ?? 0,
        createdAt: '2026-12-14T00:00:00.000Z',
        status: 'ready',
        candidate: { kind: 'new', name: '旧版分类' },
        provider: 'dsh',
        model: 'dsh-default',
        modelLabel: 'DSH 默认测试模型',
        basis: 'transcript',
      }
    })
    await e.service.start()
    await waitFor(e)
    const entry = e.service.data.entries.find((item) => item.id === entryId)!
    expect(entry.categorySource).toBe('adopted')
    expect(entry.suggestion?.status).toBe('adopted')
    expect(entry.categoryIds).toHaveLength(1)
    expect(e.service.data.categories.find((category) => category.id === entry.categoryIds[0])?.name).toBe('旧版分类')
  })

  it('a manual classification wins: no further suggestion overwrites it', async () => {
    const e = await env({ runtime: { llm: routedPresentationLlm([]) } })
    const { entryId } = await importOne(e)
    await waitFor(e)
    const entry = e.service.data.entries[0]!
    expect(entry.categoryIds.length).toBeGreaterThan(0)
    const category = await e.service.createCategory({ name: '我的主题' })
    const updated = await e.service.updateEntry({ id: entryId, patch: { categoryIds: [category.id], starred: true, note: '我的笔记' } })
    expect(updated.categoryIds).toEqual([category.id])
    expect(updated.categorySource).toBe('manual')
    // Refreshing the transcript must not move a manually-classified entry.
    await e.service.refreshEntry({ id: entryId, parts: ['transcript', 'suggest'] })
    await waitFor(e)
    expect(e.service.data.entries[0]!.categoryIds).toEqual([category.id])
    expect(e.service.data.entries[0]!.note).toBe('我的笔记')
    expect(e.service.data.entries[0]!.starred).toBe(true)
  })
})

describe('dedupe, persistence and deletion', () => {
  it('merges repeated imports by video id, not by title', async () => {
    const e = await env()
    const first = await e.service.confirmImport({
      picks: [{ url: VIDEO_URL, kind: 'video', videoId: '7000000000000000001' }],
      requestId: 'same-request',
    })
    expect(first.createdIds).toHaveLength(1)
    await waitFor(e)
    const second = await e.service.confirmImport({
      picks: [{ url: 'https://v.douyin.com/other/', kind: 'video', videoId: '7000000000000000001' }],
    })
    expect(second.createdIds).toHaveLength(0)
    expect(second.existingIds).toEqual(first.createdIds)
    expect(e.service.data.entries).toHaveLength(1)
    // Same request key replays without creating a second task or entry.
    const replay = await e.service.confirmImport({
      picks: [{ url: VIDEO_URL, kind: 'video', videoId: '7000000000000000001' }],
      requestId: 'same-request',
    })
    expect(replay).toMatchObject({ createdIds: first.createdIds, existingIds: [], taskIds: [] })
    expect(e.service.data.entries).toHaveLength(1)
  })

  it('keeps the saved link when metadata fails and upgrades the entry when a later import supplies the video id', async () => {
    const e = await env({ runtime: { resolveVideo: async () => { throw new Error('offline') } } })
    const SHORT = 'https://v.douyin.com/offlineShort/'
    const saved = await e.service.confirmImport({ picks: [{ url: SHORT, kind: 'video' }] })
    await waitFor(e)
    let entry = e.service.data.entries[0]!
    expect(entry.url).toBe('https://v.douyin.com/offlineShort')
    expect(entry.videoId).toBeUndefined()
    expect(entry.status.info).toBe('failed')
    expect(e.service.data.tasks.find((t) => t.id === saved.taskIds[0])?.state).toBe('failed')
    const again = await e.service.confirmImport({ picks: [{ url: SHORT, kind: 'video', videoId: '7000000000000000001' }] })
    expect(again.createdIds).toEqual([])
    expect(again.existingIds).toEqual(saved.createdIds)
    entry = e.service.data.entries[0]!
    expect(entry.videoId).toBe('7000000000000000001')
    expect(entry.canonicalKey).toBe('video:douyin:7000000000000000001')
  })

  it('persists notes, stars and categories across store reopen', async () => {
    const e = await env()
    const { entryId } = await importOne(e, VIDEO_URL, 'initial')
    await waitFor(e)
    const entry = e.service.data.entries[0]!
    const category = await e.service.createCategory({ name: '商业观察' })
    await e.service.updateEntry({ id: entryId, patch: { note: '持久化笔记', starred: true, categoryIds: [category.id] } })
    // Re-open the same directory through a fresh LibraryStore.
    const { LibraryStore } = await import('../src/store.js')
    const store2 = await LibraryStore.open({ dataDir: e.dataDir })
    const data2 = store2.snapshot()
    expect(data2.entries[0]!.note).toBe('持久化笔记')
    expect(data2.entries[0]!.starred).toBe(true)
    expect(data2.categories[0]!.name).toBe('商业观察')
    await store2.close()
  })

  it('deleting an entry removes local data and conversation links but keeps other entries', async () => {
    const e = await env()
    const { entryId, taskId } = await importOne(e)
    await waitFor(e)
    await e.service.linkConversation({ sessionId: 'session-1', scope: { kind: 'entry', entryId }, title: '分析' })
    expect(e.service.getEntryDetail(entryId)?.conversations).toHaveLength(1)
    const removed = await e.service.deleteEntry({ id: entryId })
    expect(removed.removedConversationLinks).toBe(1)
    expect(e.service.getEntryDetail(entryId)).toBeNull()
    expect(e.service.data.tasks.some((t) => t.id === taskId)).toBe(false)
    expect(e.service.data.conversations).toHaveLength(0)
    await expect(e.service.deleteEntry({ id: entryId })).rejects.toBeInstanceOf(ServiceError)
  })
})

describe('categories', () => {
  it('creates at most one same-name global category, reorders, rejects rename collisions and supports explicit merging', async () => {
    const e = await env()
    const { entryId } = await importOne(e)
    await waitFor(e)
    const a = await e.service.createCategory({ name: '商业观察' })
    const again = await e.service.createCategory({ name: ' #商业观察 ' })
    expect(again.id).toBe(a.id)
    const b = await e.service.createCategory({ name: '内容方法' })
    await e.service.updateEntry({ id: entryId, patch: { categoryIds: [a.id] } })
    const reordered = await e.service.reorderCategories({ orderedIds: [b.id, a.id] })
    expect(reordered.map((t) => t.id)).toEqual([b.id, a.id])
    await expect(e.service.renameCategory({ id: a.id, name: '内容方法' })).rejects.toBeInstanceOf(ServiceError)
    const merged = await e.service.mergeCategories({ sourceId: a.id, targetId: b.id })
    expect(merged.removedCategoryId).toBe(a.id)
    expect(e.service.data.entries[0]!.categoryIds).toEqual([b.id])
    expect(e.service.data.categories).toHaveLength(1)
  })

  it('deleting a category never deletes entries; uncategorized is an explicit manual decision', async () => {
    const e = await env()
    const { entryId } = await importOne(e)
    await waitFor(e)
    const a = await e.service.createCategory({ name: 'A' })
    const b = await e.service.createCategory({ name: 'B' })
    await e.service.updateEntry({ id: entryId, patch: { categoryIds: [a.id] } })
    const moved = await e.service.deleteCategory({ id: a.id, moveTo: { kind: 'category', categoryId: b.id } })
    expect(moved.movedEntryIds).toEqual([entryId])
    expect(e.service.data.entries[0]!.categoryIds).toEqual([b.id])
    expect(e.service.data.entries).toHaveLength(1)
    const toUnclassified = await e.service.deleteCategory({ id: b.id, moveTo: { kind: 'uncategorized' } })
    expect(toUnclassified.movedEntryIds).toEqual([entryId])
    expect(e.service.data.entries[0]!.categoryIds).toEqual([])
    expect(e.service.data.entries[0]!.categorySource).toBe('manual')
    expect(e.service.data.categories).toHaveLength(0)
    const empty = await e.service.createCategory({ name: '空分类' })
    const removed = await e.service.deleteCategory({ id: empty.id })
    expect(removed.movedEntryIds).toEqual([])
    expect(e.service.data.categories).toHaveLength(0)
  })

  it('allows moving an entry into a category regardless of the creator namespace', async () => {
    let calls = 0
    const e = await env({
      runtime: {
        resolveVideo: async (url: string) => {
          calls += 1
          const id = url.match(/video\/(\d+)/)?.[1] ?? String(calls)
          return defaultVideoInfo({ videoId: id, authorName: id === '1' ? '甲博主' : '乙博主' })
        },
      },
    })
    const a = await e.service.confirmImport({ picks: [{ url: 'https://www.douyin.com/video/1', kind: 'video', videoId: '1' }] })
    await waitFor(e)
    const b = await e.service.confirmImport({ picks: [{ url: 'https://www.douyin.com/video/2', kind: 'video', videoId: '2' }] })
    await waitFor(e)
    const entryA = e.service.data.entries.find((x) => x.id === a.createdIds[0])!
    const entryB = e.service.data.entries.find((x) => x.id === b.createdIds[0])!
    expect(entryA.creatorId).not.toBe(entryB.creatorId)
    const category = await e.service.createCategory({ name: '全局分类' })
    const updated = await e.service.updateEntry({ id: entryA.id, patch: { categoryIds: [category.id] } })
    expect(updated.categoryIds).toEqual([category.id])
    expect(e.service.data.entries.find((x) => x.id === entryB.id)!.categoryIds).toEqual([])
  })

  it('keeps a manual move to unclassified final until the user explicitly asks to reclassify', async () => {
    const e = await env({ runtime: { llm: routedPresentationLlm([]) } })
    const { entryId } = await importOne(e)
    await waitFor(e)
    expect(e.service.data.entries[0]!.categoryIds.length).toBeGreaterThan(0)
    const updated = await e.service.updateEntry({ id: entryId, patch: { categoryIds: [] } })
    expect(updated.categorySource).toBe('manual')
    await e.service.refreshEntry({ id: entryId, parts: ['transcript', 'suggest'] })
    await waitFor(e)
    expect(e.service.data.entries[0]!.categorySource).toBe('manual')
    expect(e.service.data.entries[0]!.categoryIds).toEqual([])
    // An explicit reclassify applies the result automatically.
    await e.service.regenerateSuggestion({ id: entryId })
    await waitFor(e)
    expect(e.service.data.entries[0]!.suggestion?.status).toBe('adopted')
    expect(e.service.data.entries[0]!.categoryIds.length).toBeGreaterThan(0)
  })

  it('lets one entry belong to several categories and reflects every membership in detail, counts and search', async () => {
    const e = await env({ runtime: { llm: routedPresentationLlm([]) } })
    const { entryId } = await importOne(e)
    await waitFor(e)
    const a = await e.service.createCategory({ name: '商业观察' })
    const b = await e.service.createCategory({ name: '内容方法' })

    // Duplicate IDs are de-duplicated while preserving the user's order.
    const updated = await e.service.updateEntry({ id: entryId, patch: { categoryIds: [a.id, b.id, a.id] } })
    expect(updated.categoryIds).toEqual([a.id, b.id])
    expect(updated.categorySource).toBe('manual')
    const detail = e.service.getEntryDetail(entryId)!
    expect(detail.categories.map((category) => category.id)).toEqual([a.id, b.id])

    const snapshot = await e.service.snapshot()
    expect(snapshot.counts.byCategory).toMatchObject({ [a.id]: 1, [b.id]: 1 })
    expect(snapshot.counts.uncategorized).toBe(0)
    expect(snapshot.entries.find((entry) => entry.id === entryId)?.categoryIds).toEqual([a.id, b.id])

    // Each category scope includes the entry, and uncategorized excludes it.
    const inA = e.service.search({ query: b.name, scope: { kind: 'category', categoryId: a.id } })
    expect(inA.items.map((item) => item.entryId)).toEqual([entryId])
    expect(inA.items[0]?.path.at(-1)).toBe('商业观察、内容方法')
    const inB = e.service.search({ query: a.name, scope: { kind: 'category', categoryId: b.id } })
    expect(inB.items.map((item) => item.entryId)).toEqual([entryId])
    expect(e.service.search({ query: b.name, scope: { kind: 'uncategorized' } }).total).toBe(0)

    // Clearing every category is an explicit manual "未归类" decision.
    const cleared = await e.service.updateEntry({ id: entryId, patch: { categoryIds: [] } })
    expect(cleared.categoryIds).toEqual([])
    expect(cleared.categorySource).toBe('manual')
    const afterClear = await e.service.snapshot()
    expect(afterClear.counts.uncategorized).toBe(1)
    expect(afterClear.counts.byCategory[a.id] ?? 0).toBe(0)
    expect(afterClear.counts.byCategory[b.id] ?? 0).toBe(0)

    // The deprecated single-category alias still works for older clients/tools.
    const legacy = await e.service.updateEntry({ id: entryId, patch: { categoryId: b.id } })
    expect(legacy.categoryIds).toEqual([b.id])
    const legacyClear = await e.service.updateEntry({ id: entryId, patch: { categoryId: null } })
    expect(legacyClear.categoryIds).toEqual([])
  })

  it('rejects unknown categories and mixed legacy/new category fields', async () => {
    const e = await env({ runtime: { llm: routedPresentationLlm([]) } })
    const { entryId } = await importOne(e)
    await waitFor(e)
    const a = await e.service.createCategory({ name: '商业观察' })
    const b = await e.service.createCategory({ name: '内容方法' })
    await expect(
      e.service.updateEntry({ id: entryId, patch: { categoryIds: [a.id, 'cat_missing'] } }),
    ).rejects.toBeInstanceOf(ServiceError)
    await expect(
      e.service.updateEntry({ id: entryId, patch: { categoryIds: [a.id], categoryId: b.id } }),
    ).rejects.toBeInstanceOf(ServiceError)
    // A failed patch must not partially apply.
    expect(e.service.data.entries[0]!.categoryIds).not.toContain('cat_missing')
    const valid = await e.service.updateEntry({ id: entryId, patch: { categoryIds: [a.id] } })
    expect(valid.categoryIds).toEqual([a.id])
  })

  it('removes only the deleted category from multi-category entries and de-duplicates merged categories', async () => {
    const e = await env({ runtime: { llm: routedPresentationLlm([]) } })
    const { entryId } = await importOne(e)
    await waitFor(e)
    const a = await e.service.createCategory({ name: 'A' })
    const b = await e.service.createCategory({ name: 'B' })
    const c = await e.service.createCategory({ name: 'C' })
    await e.service.updateEntry({ id: entryId, patch: { categoryIds: [a.id, b.id] } })

    // Deleting A without a destination is refused while it still has entries.
    await expect(e.service.deleteCategory({ id: a.id })).rejects.toBeInstanceOf(ServiceError)
    expect(e.service.data.entries[0]!.categoryIds).toEqual([a.id, b.id])

    // "Only remove this category": B stays, so the entry is not uncategorized.
    const removed = await e.service.deleteCategory({ id: a.id, moveTo: { kind: 'uncategorized' } })
    expect(removed.movedEntryIds).toEqual([entryId])
    expect(e.service.data.entries[0]!.categoryIds).toEqual([b.id])
    expect(e.service.data.categories.map((category) => category.id)).not.toContain(a.id)

    // Moving the deleted category to C adds C while keeping B.
    const moved = await e.service.deleteCategory({ id: b.id, moveTo: { kind: 'category', categoryId: c.id } })
    expect(moved.movedEntryIds).toEqual([entryId])
    expect(e.service.data.entries[0]!.categoryIds).toEqual([c.id])

    await e.service.updateEntry({ id: entryId, patch: { categoryIds: [c.id] } })
    const d = await e.service.createCategory({ name: 'D' })
    await e.service.updateEntry({ id: entryId, patch: { categoryIds: [c.id, d.id] } })
    // Merging C into D when the entry already has D must not duplicate it.
    const merged = await e.service.mergeCategories({ sourceId: c.id, targetId: d.id })
    expect(merged.movedEntryIds).toEqual([entryId])
    expect(e.service.data.entries[0]!.categoryIds).toEqual([d.id])
    const detail = e.service.getEntryDetail(entryId)!
    expect(detail.categories.map((category) => category.id)).toEqual([d.id])
  })

  it('does not overwrite a manual multi-category choice on refresh or auto-classification', async () => {
    const e = await env({ runtime: { llm: routedPresentationLlm([]) } })
    await e.service.updateSettings({ patch: { autoSuggest: false } })
    const { entryId } = await importOne(e)
    await waitFor(e)
    const a = await e.service.createCategory({ name: '商业观察' })
    const b = await e.service.createCategory({ name: '内容方法' })
    await e.service.updateEntry({ id: entryId, patch: { categoryIds: [a.id, b.id] } })
    await e.service.updateSettings({ patch: { autoSuggest: true } })
    await e.service.refreshEntry({ id: entryId, parts: ['suggest'] })
    await waitFor(e)
    const entry = e.service.data.entries.find((item) => item.id === entryId)!
    expect(entry.categoryIds).toEqual([a.id, b.id])
    expect(entry.categorySource).toBe('manual')
    await expect(e.service.regenerateSuggestion({ id: entryId })).rejects.toBeInstanceOf(ServiceError)
  })
})

describe('transcription fallback and recovery', () => {
  it('skips a provider without a key and records the actual backup provider', async () => {
    const e = await env({
      runtime: {
        resolveCredential: async (ref) => (ref === 'MEDIA_COLLECTION_BOARD_BACKUP' ? 'backup-key' : undefined),
      },
    })
    await e.service.updateSettings({
      patch: {
        transcription: {
          providers: [
            { ...(await import('./helpers.js')).SILICONFLOW },
            { ...(await import('./helpers.js')).BACKUP_PROVIDER },
          ],
        },
      },
    })
    const { entryId } = await importOne(e)
    await waitFor(e)
    const entry = e.service.data.entries[0]!
    expect(entry.status.transcript).toBe('ready')
    expect(entry.transcript?.providerLabel).toBe('备用转写')
    expect(entry.transcript?.model).toBe('whisper-backup')
    expect(entryId).toBeTruthy()
    const task = e.service.data.tasks.find((t) => t.entryId === entryId)!
    expect(task.steps.find((s) => s.key === 'transcribe')?.detail).toContain('备用转写')
  })

  it('keeps the old transcript when a refresh fails, then retries only the failed step', async () => {
    const e = await env()
    const { entryId, taskId } = await importOne(e)
    await waitFor(e)
    const oldTranscript = e.service.data.entries[0]!.transcript!
    const oldText = oldTranscript.text
    await e.service.updateEntry({ id: entryId, patch: { note: '不能丢的笔记', starred: true } })

    const failing = e.runtime.transcribeAudio!
    e.runtime.transcribeAudio = (async () => {
      throw new Error('temporary outage')
    }) as never
    const refresh = await e.service.refreshEntry({ id: entryId, parts: ['transcript'] })
    await waitFor(e)
    const afterFail = e.service.data.entries[0]!
    expect(afterFail.transcript?.text).toBe(oldText)
    expect(afterFail.status.transcript).toBe('ready')
    expect(afterFail.note).toBe('不能丢的笔记')
    expect(afterFail.starred).toBe(true)
    const failedTask = e.service.data.tasks.find((t) => t.id === refresh.taskId)!
    expect(failedTask.state).toBe('partial')
    expect(failedTask.steps.find((s) => s.key === 'transcribe')?.state).toBe('failed')
    // Only the failed step may be retried.
    await expect(e.service.retryTaskStep({ taskId: refresh.taskId, step: 'media' })).rejects.toBeInstanceOf(ServiceError)
    e.runtime.transcribeAudio = failing
    await e.service.retryTaskStep({ taskId: refresh.taskId, step: 'transcribe' })
    await waitFor(e)
    const retried = e.service.data.tasks.find((t) => t.id === refresh.taskId)!
    expect(retried.state).toBe('succeeded')
    expect(retried.steps.find((s) => s.key === 'transcribe')?.state).toBe('done')
    expect(e.service.data.entries[0]!.transcript?.version).toBe((oldTranscript.version ?? 1) + 1)
    expect(e.service.data.entries[0]!.status.transcript).toBe('ready')
    expect(taskId).toBeTruthy()
  })


  it('fails fast with a dependency hint when ffmpeg cannot run, without downloading, and never leaves 处理中', async () => {
    const { makeFakeMedia } = await import('./helpers.js')
    const media = makeFakeMedia()
    let downloads = 0
    media.checkFfmpeg = async () => ({ available: false, message: 'ffmpeg 无法正常运行' })
    media.downloadMedia = async () => {
      downloads += 1
      throw new Error('should not download')
    }
    const e = await env({ runtime: { media } })
    const { entryId } = await importOne(e)
    await waitFor(e)
    expect(downloads).toBe(0)
    const entry = e.service.data.entries[0]!
    expect(entry.status.transcript).toBe('failed')
    expect(entry.transcript?.error?.category).toBe('dependency-missing')
    expect(entry.transcript?.error?.nextAction).toBe('settings-environment')
    expect(entry.transcript?.text).toBe('')
    const task = e.service.data.tasks.find((t) => t.entryId === entryId)!
    expect(task.steps.find((s) => s.key === 'media')?.error?.category).toBe('dependency-missing')
    expect(task.steps.find((s) => s.key === 'transcribe')?.state).toBe('skipped')
    expect(task.state).not.toBe('running')
    expect(existsSync(join(e.store.tmpDir, task.id))).toBe(false)
  })

  it('requeues later skipped steps after a retry so repairing ffmpeg can finish the transcript', async () => {
    const { makeFakeMedia } = await import('./helpers.js')
    const media = makeFakeMedia()
    media.checkFfmpeg = async () => ({
      available: false,
      message: '检测到 ffmpeg，但它无法正常运行',
      reason: 'broken',
      technical: 'Library not loaded: /opt/homebrew/opt/x265/lib/libx265.216.dylib',
    })
    const e = await env({ runtime: { media } })
    const { entryId } = await importOne(e)
    await waitFor(e)
    const before = e.service.data.tasks.find((t) => t.entryId === entryId)!
    expect(before.steps.find((s) => s.key === 'media')?.state).toBe('failed')
    expect(before.steps.find((s) => s.key === 'transcribe')?.state).toBe('skipped')
    expect(e.service.data.entries[0]!.status.transcript).toBe('failed')

    media.checkFfmpeg = async () => ({ available: true, version: 'ffmpeg version fixed' })
    await e.service.retryTaskStep({ taskId: before.id, step: 'media' })
    await waitFor(e)
    const after = e.service.data.tasks.find((t) => t.id === before.id)!
    expect(after.steps.find((s) => s.key === 'media')?.state).toBe('done')
    expect(after.steps.find((s) => s.key === 'transcribe')?.state).toBe('done')
    expect(after.state).toBe('succeeded')
    expect(e.service.data.entries[0]!.status.transcript).toBe('ready')
    expect(e.service.data.entries[0]!.transcript?.text).toContain('第一段文字')
  })

  it('shows the real ffmpeg diagnostic and a repair command when ffmpeg is installed but broken', async () => {
    const { makeFakeMedia } = await import('./helpers.js')
    const media = makeFakeMedia()
    media.checkFfmpeg = async () => ({
      available: false,
      message: '检测到 ffmpeg，但它无法正常运行（安装可能不完整或依赖缺失）。',
      reason: 'broken',
      technical: 'dyld: Library not loaded: /opt/homebrew/opt/x265/lib/libx265.216.dylib',
    })
    const e = await env({ runtime: { media } })
    const health = await e.service.health(true)
    const item = health.items.find((i) => i.id === 'ffmpeg')!
    expect(item.status).toBe('needs-action')
    expect(item.message).toContain('libx265.216.dylib')
    expect(item.command).toBe(
      process.platform === 'darwin' ? 'brew reinstall ffmpeg' : 'sudo apt install --reinstall ffmpeg',
    )
    expect(health.ffmpeg.status).toBe('broken')
  })

  it('marks the transcript unavailable when no provider is configured and still succeeds the task', async () => {
    const e = await env()
    await e.service.updateSettings({ patch: { transcription: { providers: [] } } })
    const { entryId } = await importOne(e)
    await waitFor(e)
    const entry = e.service.data.entries[0]!
    expect(entry.status.transcript).toBe('unavailable')
    expect(entry.status.transcript).not.toBe('ready')
    expect(entry.transcript?.text ?? '').toBe('')
    expect(entry.transcript?.error?.nextAction).toBe('settings-transcription')
    const task = e.service.data.tasks.find((t) => t.entryId === entryId)!
    expect(task.state).toBe('succeeded')
    expect(task.steps.find((s) => s.key === 'transcribe')?.state).toBe('unavailable')
    expect(e.service.data.entries[0]!.url).toBeTruthy()
  })

  it('cancels an in-flight task and cleans its temp dir', async () => {
    const e = await env()
    const original = e.runtime.transcribeAudio!
    let abortedSeen = false
    e.runtime.transcribeAudio = ((req: { signal?: AbortSignal }) => {
      return new Promise((_resolve, reject) => {
        req.signal?.addEventListener('abort', () => {
          abortedSeen = true
          const error = new Error('已取消')
          error.name = 'AbortError'
          reject(error)
        })
      })
    }) as never
    const { entryId } = await importOne(e)
    const taskId = e.service.data.entries.find((x) => x.id === entryId)!.lastTaskId!
    // Wait until the transcribe step is actually running.
    for (let i = 0; i < 200; i += 1) {
      const task = e.service.data.tasks.find((t) => t.id === taskId)
      const step = task?.steps.find((s) => s.key === 'transcribe')
      if (step?.state === 'running') break
      await new Promise((resolve) => setTimeout(resolve, 5))
    }
    const cancelled = await e.service.cancelTask({ taskId })
    expect(cancelled.task.state).toBe('cancelled')
    await waitFor(e)
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(abortedSeen).toBe(true)
    expect(e.service.data.tasks.find((t) => t.id === taskId)?.state).toBe('cancelled')
    expect(existsSync(join(e.store.tmpDir, taskId))).toBe(false)
    e.runtime.transcribeAudio = original
  })

  it('returns comments only when a provider supplies them, never fabricating zero', async () => {
    const noCapability = await env()
    await importOne(noCapability)
    await waitFor(noCapability)
    expect(noCapability.service.data.entries[0]!.status.comments).toBe('unsupported')
    expect(noCapability.service.data.entries[0]!.commentSnapshots).toHaveLength(0)

    const snapshot: CommentSnapshot = {
      id: 'cs_1',
      collectedAt: '2026-12-14T13:30:00.000Z',
      sortBasis: 'likes',
      sortLabel: '按点赞数排序',
      providerId: 'test-comments',
      providerLabel: '测试评论服务',
      totalVisible: 2,
      items: [
        { rank: 1, text: '这条评论里有一个独特词条', author: '甲', likesText: '1.2 万' },
        { rank: 2, text: '第二条评论', author: '乙', pinned: true },
      ],
    }
    const withCapability = await env({ comments: snapshot })
    await importOne(withCapability)
    await waitFor(withCapability)
    const entry = withCapability.service.data.entries[0]!
    expect(entry.status.comments).toBe('ready')
    expect(entry.commentSnapshots).toHaveLength(1)
    expect(entry.commentSnapshots[0]!.items).toHaveLength(2)
    expect(entry.commentSnapshots[0]!.sortLabel).toBe('按点赞数排序')
  })
})

describe('search, snapshot and conversations', () => {
  it('searches transcript paragraphs, notes and comments with scope + snippets', async () => {
    const e = await env()
    const { entryId } = await importOne(e, VIDEO_URL, '这条为什么值得收藏')
    await waitFor(e)
    await e.service.applyCommentsSnapshot(entryId, {
      id: 'cs_search',
      collectedAt: '2026-12-14T13:30:00.000Z',
      sortBasis: 'platform-hot',
      sortLabel: '按平台热门排序',
      providerId: 'p',
      providerLabel: '提供方',
      totalVisible: 1,
      items: [{ rank: 1, text: '评论区里也有独特线索', author: '甲' }],
    })
    const transcriptHit = e.service.search({ query: '第二段文字', scope: { kind: 'all' } })
    expect(transcriptHit.items).toHaveLength(1)
    expect(transcriptHit.items[0]!.matches[0]).toMatchObject({ field: 'transcript', paragraphIndex: 1 })
    expect(transcriptHit.items[0]!.matches[0]!.snippet).toContain('第二段文字')
    expect(transcriptHit.items[0]!.path).toEqual(['抖音', '测试博主', '未归类'])

    const noteHit = e.service.search({ query: '值得收藏', scope: { kind: 'all' } })
    expect(noteHit.items[0]!.matches.some((m) => m.field === 'note')).toBe(true)
    const commentHit = e.service.search({ query: '独特线索', scope: { kind: 'uncategorized' } })
    expect(commentHit.items[0]!.matches[0]).toMatchObject({ field: 'comments', commentRank: 1 })
    const wrongScope = e.service.search({ query: '独特线索', scope: { kind: 'channel', platform: 'other' } })
    expect(wrongScope.total).toBe(0)
    expect(e.service.search({ query: '不存在的词', scope: { kind: 'all' } }).total).toBe(0)

    const snap = await e.service.snapshot()
    expect(snap.counts.all).toBe(1)
    expect(snap.counts.byCreator).toBeTruthy()
    expect(snap.entries[0]!.notePreview).toBe('这条为什么值得收藏')
    expect(snap.health.items.length).toBeGreaterThan(0)
    expect(snap.capabilities[0]!.platform).toBe('douyin')
    expect(JSON.stringify(snap)).not.toContain('test-key')
  })

  it('builds entry and range conversation context cards and records links', async () => {
    const e = await env()
    const { entryId } = await importOne(e)
    await waitFor(e)
    const entryContext = await e.service.conversationContext({ entryId })
    expect(entryContext.title).toContain('测试视频')
    expect(entryContext.card).toContain('正在讨论')
    expect(entryContext.card).toContain('未归类')
    expect(entryContext.card).toContain('collection_read_entry')
    expect(entryContext.card).toContain('第三方')
    expect(entryContext.openingMessage).toContain('分析这条视频。')
    expect(entryContext.card).not.toContain('第一段文字')

    const rangeContext = await e.service.conversationContext({ scope: { kind: 'all' } })
    expect(rangeContext.card).toContain('当前范围')
    expect(rangeContext.card).toContain('不包含搜索关键词或筛选条件')
    expect(rangeContext.openingMessage).toBe(rangeContext.card)
    expect(rangeContext.completeness).toContain('1 条')

    const { link } = await e.service.linkConversation({ sessionId: 'sess-1', scope: { kind: 'entry', entryId }, title: '分析 · 测试视频' })
    expect(link.sessionId).toBe('sess-1')
    expect(e.service.getEntryDetail(entryId)?.conversations).toHaveLength(1)
    // Re-linking the same session updates the same record.
    await e.service.linkConversation({ sessionId: 'sess-1', scope: { kind: 'entry', entryId }, title: '分析（新标题）' })
    expect(e.service.listConversations().conversations).toHaveLength(1)
    expect(e.service.listConversations().conversations[0]!.title).toBe('分析（新标题）')
    await e.service.deleteEntry({ id: entryId })
    await expect(e.service.linkConversation({ sessionId: 'sess-2', scope: { kind: 'entry', entryId }, title: 'x' })).rejects.toBeInstanceOf(ServiceError)
    await expect(e.service.conversationContext({ entryId })).rejects.toBeInstanceOf(ServiceError)
  })

  it('settings update validates and does not expose or store credentials', async () => {
    const e = await env()
    const written: string[] = []
    e.runtime.setCredential = async (ref, value) => {
      written.push(`${ref}=${value}`)
    }
    await expect(e.service.setCredential('other:ns', 'secret')).rejects.toBeInstanceOf(ServiceError)
    await expect(e.service.setCredential('media-collection-board:custom', 'secret-value')).rejects.toBeInstanceOf(ServiceError)
    await expect(e.service.setCredential('MEDIA_COLLECTION_BOARD_CUSTOM-BAD', 'secret-value')).rejects.toBeInstanceOf(ServiceError)
    const result = await e.service.setCredential('MEDIA_COLLECTION_BOARD_CUSTOM', 'secret-value')
    expect(result).toBeTruthy()
    expect(written).toEqual(['MEDIA_COLLECTION_BOARD_CUSTOM=secret-value'])
    expect(JSON.stringify(e.service.data)).not.toContain('secret-value')
    await expect(e.service.updateSettings({ patch: { autoSuggest: false } })).resolves.toBeTruthy()
    expect(e.service.data.settings.autoSuggest).toBe(false)
    await expect(
      e.service.updateSettings({
        patch: { transcription: { providers: [{ id: 'x', kind: 'openai-compatible', label: 'X', enabled: true, baseUrl: 'not a url', model: 'm', credentialRef: 'MEDIA_COLLECTION_BOARD_X' }] } },
      }),
    ).rejects.toBeInstanceOf(ServiceError)
    const view = await e.service.settingsView()
    expect(view.health.ffmpeg.status).toBe('ok')
    expect(view.credentialRefs).toContain('MEDIA_COLLECTION_BOARD_SILICONFLOW')
    expect(view.dataDir).toBe(e.dataDir)
  })
})

describe('caption presentation pipeline', () => {
  it('auto-extracts a headline and summary from a long caption once info is fetched', async () => {
    const log: PresentationCallLog = { presentation: [], suggestion: [] }
    const e = await env({
      runtime: {
        resolveVideo: async () => defaultVideoInfo({ title: LONG_CAPTION }),
        llm: routedPresentationLlm(
          [presentationAnswer('如何搭建 AI 一人公司', '作者讲自己把上下文扩到全部信息、把做事方式改成雇 AI 跑工作流。')],
          log,
        ),
      },
    })
    const { entryId } = await importOne(e)
    await waitFor(e)
    const entry = e.service.data.entries[0]!
    expect(entry.id).toBe(entryId)
    expect(entry.title).toBe(LONG_CAPTION)
    expect(entry.presentation?.status).toBe('ready')
    expect(entry.presentation?.headline).toBe('如何搭建 AI 一人公司')
    expect(entry.presentation?.summary).toContain('雇 AI 跑工作流')
    expect(entry.presentation?.sourceFingerprint).toBe(titleFingerprint(LONG_CAPTION))
    expect(entry.presentation?.provider).toBe('dsh')
    expect(entry.presentation?.model).toBe('dsh-default')
    expect(e.service.summaries()[0]?.presentation?.headline).toBe('如何搭建 AI 一人公司')
    expect(log.presentation).toHaveLength(1)
    expect(log.presentation[0]).toContain(LONG_CAPTION)
    expect(log.presentation[0]).toContain('<caption>')
    // Presentation input is caption-only, never the transcript.
    expect(log.presentation[0]).not.toContain('第一段文字')
  })

  it('does not request extraction for a short caption and leaves no presentation record', async () => {
    const log: PresentationCallLog = { presentation: [], suggestion: [] }
    const e = await env({ runtime: { llm: routedPresentationLlm([presentationAnswer('不会用到', '不会用到的一段摘要内容。')], log) } })
    const { entryId } = await importOne(e)
    await waitFor(e)
    const entry = e.service.data.entries.find((item) => item.id === entryId)!
    expect(log.presentation).toHaveLength(0)
    expect(entry.presentation).toBeUndefined()
    expect(entry.title).toBe(defaultVideoInfo().title)
  })

  it('honours autoPresentation=false and still allows manual extraction', async () => {
    const log: PresentationCallLog = { presentation: [], suggestion: [] }
    const e = await env({
      runtime: {
        resolveVideo: async () => defaultVideoInfo({ title: LONG_CAPTION }),
        llm: routedPresentationLlm(
          [presentationAnswer('如何搭建 AI 一人公司', '作者讲自己把上下文扩到全部信息、把做事方式改成雇 AI 跑工作流。')],
          log,
        ),
      },
    })
    await e.service.updateSettings({ patch: { autoPresentation: false } })
    expect(e.service.data.settings.autoPresentation).toBe(false)
    const { entryId } = await importOne(e)
    await waitFor(e)
    expect(log.presentation).toHaveLength(0)
    expect(e.service.data.entries[0]?.presentation).toBeUndefined()

    const res = await e.service.regeneratePresentation({ id: entryId })
    expect(res.entry.id).toBe(entryId)
    await waitFor(e)
    expect(e.service.data.entries[0]?.presentation?.status).toBe('ready')
    expect(e.service.data.entries[0]?.presentation?.headline).toBe('如何搭建 AI 一人公司')
    expect(log.presentation).toHaveLength(1)
  })

  it('keeps the rule fallback when extraction fails, then retries on demand', async () => {
    const log: PresentationCallLog = { presentation: [], suggestion: [] }
    const e = await env({
      runtime: {
        resolveVideo: async () => defaultVideoInfo({ title: LONG_CAPTION }),
        llm: routedPresentationLlm(
          [
            new Error('model unavailable (fake)'),
            presentationAnswer('如何搭建 AI 一人公司', '作者讲自己把上下文扩到全部信息、把做事方式改成雇 AI 跑工作流。'),
          ],
          log,
        ),
      },
    })
    const { entryId } = await importOne(e)
    await waitFor(e)
    const failed = e.service.data.entries[0]!
    expect(failed.presentation?.status).toBe('failed')
    expect(failed.presentation?.headline).toBeUndefined()
    expect(failed.presentation?.error?.message).toContain('暂时没能提炼')
    expect(fallbackHeadline(failed.title)).toBe('如何搭建 AI 一人公司')
    expect(log.presentation).toHaveLength(1)

    await e.service.regeneratePresentation({ id: entryId })
    await waitFor(e)
    const retried = e.service.data.entries[0]!
    expect(retried.presentation?.status).toBe('ready')
    expect(retried.presentation?.headline).toBe('如何搭建 AI 一人公司')
    expect(log.presentation).toHaveLength(2)
  })

  it('invalidates an old result when the caption changes and regenerates it', async () => {
    const log: PresentationCallLog = { presentation: [], suggestion: [] }
    const e = await env({
      runtime: {
        resolveVideo: async () => defaultVideoInfo({ title: LONG_CAPTION }),
        llm: routedPresentationLlm(
          [
            presentationAnswer('旧的短标题', '作者介绍了旧的上下文与工作流做法。'),
            presentationAnswer('新的短标题', '作者介绍了新的上下文与工作流做法。'),
          ],
          log,
        ),
      },
    })
    const { entryId } = await importOne(e)
    await waitFor(e)
    expect(e.service.data.entries[0]?.presentation?.headline).toBe('旧的短标题')
    expect(log.presentation).toHaveLength(1)

    const newTitle =
      '更新后的长文案：这一条重新讲了搭 AI 一人公司的思路、上下文调整和工作流维护机制，内容比上一次更长。#更新'
    await e.service.applyVideoInfo(entryId, defaultVideoInfo({ title: newTitle }))
    await waitFor(e)
    const entry = e.service.data.entries[0]!
    expect(entry.title).toBe(newTitle)
    expect(entry.presentation?.status).toBe('ready')
    expect(entry.presentation?.headline).toBe('新的短标题')
    expect(entry.presentation?.sourceFingerprint).toBe(titleFingerprint(newTitle))
    expect(log.presentation).toHaveLength(2)
  })

  it('records a clear failure when manual extraction runs without a usable model', async () => {
    const e = await env({ runtime: { resolveVideo: async () => defaultVideoInfo({ title: LONG_CAPTION }) } })
    e.runtime.llm = undefined
    e.runtime.getDefaultModel = () => undefined
    const { entryId } = await importOne(e)
    await waitFor(e)
    expect(e.service.data.entries[0]?.presentation).toBeUndefined()

    const res = await e.service.regeneratePresentation({ id: entryId })
    expect(res.entry.presentation?.status).toBe('failed')
    expect(res.entry.presentation?.error?.message).toContain('暂无可用模型')
    expect(res.entry.presentation?.error?.nextAction).toBe('open-dsh-models')
  })

  it('searches the derived headline and summary while returning the short title', async () => {
    const log: PresentationCallLog = { presentation: [], suggestion: [] }
    const e = await env({
      runtime: {
        resolveVideo: async () => defaultVideoInfo({ title: LONG_CAPTION }),
        llm: routedPresentationLlm(
          [presentationAnswer('独立创作者增长三法', '作者拆解了只出现在摘要里的独特词。')],
          log,
        ),
      },
    })
    await importOne(e)
    await waitFor(e)

    const headlineHit = e.service.search({ query: '独立创作者增长三法', scope: { kind: 'all' } })
    expect(headlineHit.total).toBe(1)
    expect(headlineHit.items[0]?.title).toBe('独立创作者增长三法')
    expect(headlineHit.items[0]?.matches.some((match) => match.field === 'title')).toBe(true)

    const summaryHit = e.service.search({ query: '独特词', scope: { kind: 'all' } })
    expect(summaryHit.total).toBe(1)
    expect(summaryHit.items[0]?.title).toBe('独立创作者增长三法')
    expect(summaryHit.items[0]?.matches.some((match) => match.field === 'summary')).toBe(true)

    // The untouched original caption is still searchable too.
    const rawHit = e.service.search({ query: '上一条讲了', scope: { kind: 'all' } })
    expect(rawHit.total).toBe(1)
  })
})
