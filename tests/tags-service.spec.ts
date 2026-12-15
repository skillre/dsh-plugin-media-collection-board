import { afterEach, describe, expect, it } from 'vitest'
import { defaultVideoInfo, importOne, makeTestEnv, waitFor, type TestEnv } from './helpers.js'
import type { SuggestionLlm } from '../src/suggest.js'

const cleanups: (() => Promise<void>)[] = []
afterEach(async () => {
  while (cleanups.length > 0) await (cleanups.pop() as () => Promise<void>)()
})
async function env(options?: Parameters<typeof makeTestEnv>[0]): Promise<TestEnv> {
  const created = await makeTestEnv(options)
  cleanups.push(created.cleanup)
  return created
}

function taggingLlm(tagsAnswer: string): SuggestionLlm {
  return {
    async *stream(options) {
      const system = options.system ?? ''
      const text = system.includes('内容标签') ? tagsAnswer : JSON.stringify({ kind: 'new', name: '提示词模板' })
      yield { type: 'text-delta', index: 0, text }
      yield { type: 'finish', reason: { kind: 'stop' } }
    },
  }
}

describe('caption hashtags and AI content tags', () => {
  it('extracts caption tags, attaches AI tags with provenance/dedupe, and counts bindings', async () => {
    const e = await env({
      runtime: {
        resolveVideo: async () => defaultVideoInfo({ title: '#AI工具 实测 #效率提升' }),
        llm: taggingLlm(JSON.stringify({ tags: [
          { name: 'AI 工具', evidence: '第一段文字' },
          { name: '提示词模板', evidence: '第二段文字' },
        ] })),
      },
    })
    const { entryId } = await importOne(e)
    await waitFor(e)
    const entry = e.service.data.entries[0]!
    const tags = e.service.data.tags
    const byName = (name: string) => tags.find((tag) => tag.name === name)
    expect(byName('AI工具')).toBeTruthy()
    expect(byName('效率提升')).toBeTruthy()
    expect(byName('提示词模板')).toBeTruthy()
    // "AI 工具" normalizes to the same key as caption "AI工具" → one binding, two origins.
    const aiBinding = entry.tags!.find((binding) => binding.tagId === byName('AI工具')!.id)!
    expect(aiBinding.origins.map((origin) => origin.kind).sort()).toEqual(['ai', 'caption'])
    expect(entry.tags).toHaveLength(3)
    expect(entry.tagState?.status).toBe('ready')
    expect(entry.tagState?.generatedCount).toBe(2)
    const snap = await e.service.snapshot()
    expect(snap.counts).toMatchObject({ all: 1, tagged: 1, tagAssignments: 3 })
    expect(snap.counts.byTag[byName('AI工具')!.id]).toBe(1)
    expect(snap.entries[0]!.tags.map((item) => item.tagId).sort()).toEqual(
      [byName('AI工具')!.id, byName('效率提升')!.id, byName('提示词模板')!.id].sort(),
    )
    const tagSearch = e.service.search({ query: '提示词模板', scope: { kind: 'all' } })
    expect(tagSearch.items).toHaveLength(1)
    expect(tagSearch.items[0]!.matches[0]).toMatchObject({ field: 'tag' })
    const tagScope = { kind: 'tag' as const, tagIds: [byName('AI工具')!.id], tagMatch: 'any' as const, range: { kind: 'all' as const } }
    expect(e.service.search({ query: '第二段文字', scope: tagScope }).items).toHaveLength(1)
    expect(e.service.search({ query: '第二段文字', scope: { kind: 'tag', tagIds: ['tag_missing'], tagMatch: 'any', range: { kind: 'all' } } }).items).toHaveLength(0)
    expect(e.service.search({ query: '第二段文字', scope: { kind: 'tag', tagIds: [byName('提示词模板')!.id], tagMatch: 'any', range: { kind: 'all' } } }).items).toHaveLength(1)
    // Existing AI provenance is exposed on the detail entry.
    const detail = e.service.getEntryDetail(entryId)!
    const evidence = detail.entry.tags!.find((binding) => binding.tagId === byName('提示词模板')!.id)!.origins.find((origin) => origin.kind === 'ai')!
    expect(evidence.evidence).toBe('第二段文字')
    expect(evidence.modelLabel).toContain('DSH')
  })

  it('removes a tag as a final decision, regenerates without reviving it, and restores only on explicit action', async () => {
    const e = await env({
      runtime: {
        resolveVideo: async () => defaultVideoInfo({ title: '#AI工具 实测' }),
        llm: taggingLlm(JSON.stringify({ tags: [
          { name: 'AI 工具', evidence: '第一段文字' },
          { name: '提示词模板', evidence: '第二段文字' },
        ] })),
      },
    })
    const { entryId } = await importOne(e)
    await waitFor(e)
    const tags = e.service.data.tags
    const aiId = tags.find((tag) => tag.name === 'AI工具')!.id
    const contentId = tags.find((tag) => tag.name === '提示词模板')!.id
    await e.service.removeEntryTag({ entryId, tagId: contentId })
    let entry = e.service.data.entries[0]!
    expect(entry.tags!.some((binding) => binding.tagId === contentId)).toBe(false)
    expect(entry.removedTags!.some((item) => item.tagId === contentId)).toBe(true)
    expect(entry.tagState?.status).toBe('ready')
    expect(entry.tagState?.generatedCount).toBe(2)
    let snap = await e.service.snapshot()
    expect(snap.counts.byTag[contentId]).toBeUndefined()
    expect(snap.counts.tagAssignments).toBe(1)

    await e.service.regenerateEntryTags({ id: entryId })
    await waitFor(e)
    entry = e.service.data.entries[0]!
    expect(entry.tags!.some((binding) => binding.tagId === contentId)).toBe(false)
    expect(entry.tags!.some((binding) => binding.tagId === aiId)).toBe(true)
    expect(entry.tagState?.generatedCount).toBe(2)
    expect(entry.removedTags!.some((item) => item.tagId === contentId)).toBe(true)
    snap = await e.service.snapshot()
    expect(snap.counts.byTag[contentId]).toBeUndefined()

    await e.service.restoreEntryTag({ entryId, tagId: contentId })
    entry = e.service.data.entries[0]!
    expect(entry.tags!.some((binding) => binding.tagId === contentId)).toBe(true)
    expect(entry.removedTags!.some((item) => item.tagId === contentId)).toBe(false)
  })

  it('honours autoTag=false and keeps manual generation available when a model exists', async () => {
    const e = await env({
      runtime: {
        resolveVideo: async () => defaultVideoInfo({ title: '#效率提升 实测' }),
        llm: taggingLlm(JSON.stringify({ tags: [{ name: '提示词模板', evidence: '第二段文字' }] })),
      },
    })
    await e.service.updateSettings({ patch: { autoTag: false } })
    const { entryId } = await importOne(e)
    await waitFor(e)
    let entry = e.service.data.entries[0]!
    expect(entry.tagState?.status).toBe('unavailable')
    expect(entry.tagState?.reason).toBe('disabled')
    expect(entry.tags!.every((binding) => binding.origins.every((origin) => origin.kind === 'caption'))).toBe(true)
    expect(e.service.data.tags.some((tag) => tag.name === '效率提升')).toBe(true)

    await e.service.regenerateEntryTags({ id: entryId })
    await waitFor(e)
    entry = e.service.data.entries[0]!
    expect(entry.tagState?.status).toBe('ready')
    expect(entry.tagState?.generatedCount).toBe(1)
    expect(entry.tags!.some((binding) => binding.origins.some((origin) => origin.kind === 'ai'))).toBe(true)
  })

  it('reports model-unavailable without pretending there are zero tags', async () => {
    const e = await env({
      runtime: {
        llm: undefined,
        resolveVideo: async () => defaultVideoInfo({ title: '#效率提升 实测' }),
      },
    })
    const { entryId } = await importOne(e)
    await waitFor(e)
    const entry = e.service.data.entries[0]!
    expect(entry.tagState?.status).toBe('unavailable')
    expect(entry.tagState?.reason).toBe('model-unavailable')
    expect(entry.tags!.some((binding) => binding.origins.some((origin) => origin.kind === 'ai'))).toBe(false)
    expect(e.service.data.tags.some((tag) => tag.name === '效率提升')).toBe(true)
    await e.service.regenerateEntryTags({ id: entryId })
    expect(e.service.data.entries[0]!.tagState?.status).toBe('unavailable')
  })

  it('reports a blocked-transcript state when the transcript itself failed', async () => {
    const e = await env({
      runtime: {
        resolveVideo: async () => defaultVideoInfo({ title: '#效率提升 实测' }),
        transcribeAudio: async () => {
          throw new Error('asr unavailable (fake)')
        },
      },
    })
    await importOne(e)
    await waitFor(e)
    const entry = e.service.data.entries[0]!
    expect(entry.tagState?.status).toBe('blocked-transcript')
    expect(entry.tagState?.reason).toBe('transcript-failed')
    expect(entry.tags!.every((binding) => binding.origins.every((origin) => origin.kind === 'caption'))).toBe(true)
  })
})
