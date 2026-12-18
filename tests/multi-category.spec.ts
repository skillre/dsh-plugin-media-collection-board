import { describe, expect, it } from 'vitest'
import type { SuggestionGenerateOptions, SuggestionLlm } from '../src/suggest.js'
import type { CategorySuggestion, SuggestionCandidate } from '../src/types.js'
import { defaultVideoInfo, importOne, makeTestEnv, waitFor } from './helpers.js'

/** Route tagging/hotword/presentation prompts away and answer the suggestion prompt with `answer`. */
function multiCategoryLlm(answer: string): SuggestionLlm {
  return {
    async *stream(options: SuggestionGenerateOptions): AsyncIterable<unknown> {
      const system = options.system ?? ''
      if (system.includes('内容标签')) {
        yield { type: 'text-delta', index: 0, text: '{"tags":[]}' }
        yield { type: 'finish', reason: { kind: 'stop' } }
        return
      }
      if (system.includes('热词候选')) {
        yield { type: 'text-delta', index: 0, text: '[]' }
        yield { type: 'finish', reason: { kind: 'stop' } }
        return
      }
      if (system.includes('短标题和摘要')) {
        yield { type: 'text-delta', index: 0, text: JSON.stringify({ headline: '短标题', summary: '一句话摘要。' }) }
        yield { type: 'finish', reason: { kind: 'stop' } }
        return
      }
      yield { type: 'text-delta', index: 0, text: answer }
      yield { type: 'finish', reason: { kind: 'stop' } }
    },
  }
}

function readyMultiSuggestion(id: string, entryId: string, candidate: SuggestionCandidate): CategorySuggestion {
  return {
    id,
    entryId,
    transcriptId: 'tr-manual',
    transcriptVersion: 1,
    createdAt: '2026-12-19T00:00:00.000Z',
    status: 'ready',
    candidate,
    provider: 'test-provider',
    model: 'test-model',
    modelLabel: '测试模型',
    basis: 'transcript',
  }
}

describe('automatic multi-category classification', () => {
  it('auto-adopts existing and new categories together in model order', async () => {
    const answer = JSON.stringify({
      categories: [
        { kind: 'existing', category: '商业观察' },
        { kind: 'new', name: '内容方法' },
      ],
    })
    const e = await makeTestEnv({
      runtime: {
        resolveVideo: async () => defaultVideoInfo({ title: '聊聊商业观察和内容方法' }),
        llm: multiCategoryLlm(answer),
      },
    })
    try {
      const existing = await e.service.createCategory({ name: '商业观察' })
      const { entryId, taskId } = await importOne(e)
      await waitFor(e)
      const snapshot = e.store.snapshot()
      const entry = snapshot.entries.find((item) => item.id === entryId)!
      const names = entry.categoryIds.map((id) => snapshot.categories.find((category) => category.id === id)?.name)
      expect(names).toEqual(['商业观察', '内容方法'])
      expect(entry.categorySource).toBe('adopted')
      expect(snapshot.categories.map((category) => category.name).sort()).toEqual(['内容方法', '商业观察'].sort())
      expect(entry.suggestion?.status).toBe('adopted')
      const created = snapshot.categories.find((category) => category.name === '内容方法')!
      expect(entry.suggestion?.candidate).toEqual({
        kind: 'multiple',
        items: [
          { kind: 'existing', categoryId: existing.id, categoryName: '商业观察' },
          { kind: 'new', name: '内容方法' },
        ],
      })
      expect(entry.categoryIds).toContain(created.id)
      const suggestStep = snapshot.tasks.find((task) => task.id === taskId)?.steps.find((step) => step.key === 'suggest')
      expect(suggestStep?.detail).toContain('商业观察、内容方法')
    } finally {
      await e.cleanup()
    }
  })

  it('keeps single-topic answers on the legacy single-category path', async () => {
    const e = await makeTestEnv({
      runtime: {
        llm: multiCategoryLlm('{"kind":"new","name":"内容方法"}'),
      },
    })
    try {
      const { entryId } = await importOne(e)
      await waitFor(e)
      const snapshot = e.store.snapshot()
      const entry = snapshot.entries.find((item) => item.id === entryId)!
      expect(entry.categoryIds).toHaveLength(1)
      expect(snapshot.categories.find((category) => category.id === entry.categoryIds[0])?.name).toBe('内容方法')
      expect(entry.suggestion?.candidate).toEqual({ kind: 'new', name: '内容方法' })
    } finally {
      await e.cleanup()
    }
  })

  it('manual adoption adds all resolvable categories and skips a deleted existing category when others remain', async () => {
    const e = await makeTestEnv()
    try {
      await e.service.updateSettings({ patch: { autoSuggest: false } })
      const existing = await e.service.createCategory({ name: '商业观察' })
      const { entryId } = await importOne(e)
      await waitFor(e)
      await e.store.mutate((draft) => {
        const entry = draft.entries.find((item) => item.id === entryId)!
        entry.categoryIds = []
        entry.categorySource = 'uncategorized'
        entry.suggestion = readyMultiSuggestion('sug-multi', entry.id, {
          kind: 'multiple',
          items: [
            { kind: 'existing', categoryId: existing.id, categoryName: existing.name },
            { kind: 'new', name: '主题乙' },
            { kind: 'existing', categoryId: 'cat_deleted', categoryName: '已经删除的分类' },
          ],
        })
      })
      const res = await e.service.adoptSuggestion({ id: 'sug-multi' })
      const snapshot = e.store.snapshot()
      const entry = snapshot.entries.find((item) => item.id === entryId)!
      expect(entry.categoryIds.map((id) => snapshot.categories.find((category) => category.id === id)?.name)).toEqual([
        '商业观察',
        '主题乙',
      ])
      expect(entry.categorySource).toBe('adopted')
      expect(res.previousCategoryIds).toEqual([])
      expect(res.createdCategory?.name).toBe('主题乙')
      expect(res.createdCategories?.map((category) => category.name)).toEqual(['主题乙'])
      expect(entry.suggestion?.status).toBe('adopted')
      expect(entry.suggestion?.candidate).toEqual({
        kind: 'multiple',
        items: [
          { kind: 'existing', categoryId: existing.id, categoryName: '商业观察' },
          { kind: 'new', name: '主题乙' },
        ],
      })
    } finally {
      await e.cleanup()
    }
  })

  it('updates multi-category candidate refs on rename, delete and merge without duplicating categories', async () => {
    const e = await makeTestEnv()
    try {
      await e.service.updateSettings({ patch: { autoSuggest: false } })
      const a = await e.service.createCategory({ name: '主题甲' })
      const b = await e.service.createCategory({ name: '主题乙' })
      const c = await e.service.createCategory({ name: '主题丙' })
      const { entryId } = await importOne(e)
      await waitFor(e)
      await e.store.mutate((draft) => {
        const entry = draft.entries.find((item) => item.id === entryId)!
        entry.categoryIds = []
        entry.categorySource = 'uncategorized'
        entry.suggestion = readyMultiSuggestion('sug-refs', entry.id, {
          kind: 'multiple',
          items: [
            { kind: 'existing', categoryId: a.id, categoryName: a.name },
            { kind: 'existing', categoryId: b.id, categoryName: b.name },
            { kind: 'new', name: '主题丁' },
          ],
        })
      })

      await e.service.renameCategory({ id: a.id, name: '主题甲改' })
      let suggestion = e.store.snapshot().entries.find((item) => item.id === entryId)!.suggestion!
      expect(suggestion.status).toBe('ready')
      expect(suggestion.candidate?.kind).toBe('multiple')
      expect(suggestion.candidate?.items?.[0]).toEqual({ kind: 'existing', categoryId: a.id, categoryName: '主题甲改' })

      await e.service.deleteCategory({ id: b.id })
      suggestion = e.store.snapshot().entries.find((item) => item.id === entryId)!.suggestion!
      expect(suggestion.status).toBe('stale')
      expect(suggestion.candidate?.items?.[1]).toEqual({ kind: 'existing', categoryName: '主题乙' })
      expect(suggestion.candidate?.items?.[1]?.categoryId).toBeUndefined()

      // Merging 主题甲改 into 主题丙 redirects the existing ref (and would dedupe if 主题丙 were already listed).
      await e.service.mergeCategories({ sourceId: a.id, targetId: c.id })
      suggestion = e.store.snapshot().entries.find((item) => item.id === entryId)!.suggestion!
      expect(suggestion.candidate?.items?.[0]).toEqual({ kind: 'existing', categoryId: c.id, categoryName: '主题丙' })
      expect(suggestion.candidate?.items).toHaveLength(3)
    } finally {
      await e.cleanup()
    }
  })

  it('cancels adoption when no proposed category can be resolved', async () => {
    const e = await makeTestEnv()
    try {
      await e.service.updateSettings({ patch: { autoSuggest: false } })
      const { entryId } = await importOne(e)
      await waitFor(e)
      await e.store.mutate((draft) => {
        const entry = draft.entries.find((item) => item.id === entryId)!
        entry.categoryIds = []
        entry.categorySource = 'uncategorized'
        entry.suggestion = readyMultiSuggestion('sug-gone', entry.id, {
          kind: 'multiple',
          items: [
            { kind: 'existing', categoryId: 'deleted-1', categoryName: '已删除甲' },
            { kind: 'existing', categoryId: 'deleted-2', categoryName: '已删除乙' },
          ],
        })
      })
      await expect(e.service.adoptSuggestion({ id: 'sug-gone' })).rejects.toMatchObject({ category: 'conflict' })
      const entry = e.store.snapshot().entries.find((item) => item.id === entryId)!
      expect(entry.categoryIds).toEqual([])
      expect(entry.suggestion?.status).toBe('ready')
    } finally {
      await e.cleanup()
    }
  })
})
