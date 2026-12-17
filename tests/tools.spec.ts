import { afterEach, describe, expect, it } from 'vitest'
import {
  COLLECTION_TOOL_NAMES,
  READ_TOOL_NAMES,
  WRITE_TOOL_NAMES,
  createCollectionApprovalHandler,
  createCollectionToolDefinitions,
  describeCollectionAction,
  type CollectionToolDefinition,
} from '../src/tools.js'
import { makeTestEnv, waitFor, type TestEnv } from './helpers.js'

const cleanups: (() => Promise<void>)[] = []
afterEach(async () => {
  while (cleanups.length > 0) await (cleanups.pop() as () => Promise<void>)()
})
async function env(): Promise<TestEnv> {
  const created = await makeTestEnv()
  cleanups.push(created.cleanup)
  return created
}
function byName(defs: CollectionToolDefinition[], name: string): CollectionToolDefinition {
  const def = defs.find((item) => item.name === name)
  if (def === undefined) throw new Error(`missing tool ${name}`)
  return def
}
async function call(def: CollectionToolDefinition, args: unknown): Promise<Record<string, unknown>> {
  return (await def.execute(args, {})) as Record<string, unknown>
}
const VIDEO_URL = 'https://www.douyin.com/video/7000000000000000001'

describe('collection tool surface', () => {
  it('exposes four read tools and three write tools, and no delete/credential tool', () => {
    const defs = createCollectionToolDefinitions({} as never)
    expect(defs.map((d) => d.name)).toEqual([...COLLECTION_TOOL_NAMES])
    expect(defs.map((d) => d.name)).toEqual([...READ_TOOL_NAMES, ...WRITE_TOOL_NAMES])
    expect(defs.some((d) => /delete|credential|connect/i.test(d.name))).toBe(false)
    for (const def of defs) {
      expect(def.parameters).toMatchObject({ type: 'object' })
      expect(def.output.render({}, { ok: true })[0]).toMatchObject({ type: 'text' })
      expect(def.description.length).toBeGreaterThan(20)
    }
  })
})

describe('read tools', () => {
  it('tree counts and creator/category structure', async () => {
    const e = await env()
    const defs = createCollectionToolDefinitions(e.service)
    const empty = await call(byName(defs, 'collection_tree'), {})
    expect(empty).toMatchObject({ ok: true, counts: { all: 0, uncategorized: 0 } })

    // Create one entry through the tool flow below, then check the tree again.
    const preview = await call(byName(defs, 'collection_preview_import'), { text: `看 ${VIDEO_URL}` })
    const token = preview.previewToken as string
    const candidateUrl = (preview.candidates as { url: string }[])[0]!.url
    const imported = await call(byName(defs, 'collection_import_selected'), { previewToken: token, urls: [candidateUrl] })
    expect(imported.createdIds).toHaveLength(1)
    await waitFor(e)
    const tree = await call(byName(defs, 'collection_tree'), {})
    expect(tree.counts).toMatchObject({ all: 1, uncategorized: 1 })
    const channels = tree.channels as { label: string; count: number; creators: { name: string; count: number }[] }[]
    expect(channels[0]).toMatchObject({ label: '抖音', count: 1 })
    expect(channels[0]!.creators[0]).toMatchObject({ name: '测试博主', count: 1 })
    expect((tree.categories as unknown[]).length).toBe(0)
  })

  it('preview is read-only and returns a token; import rejects unknown tokens and out-of-preview URLs', async () => {
    const e = await env()
    const defs = createCollectionToolDefinitions(e.service)
    const preview = await call(byName(defs, 'collection_preview_import'), { text: `看看 ${VIDEO_URL} 吧` })
    expect(preview.ok).toBe(true)
    expect(e.service.data.entries).toHaveLength(0)
    expect((preview.candidates as { title: string }[])[0]!.title).toContain('测试视频')
    const badToken = await call(byName(defs, 'collection_import_selected'), { previewToken: 'pv_bad', urls: [VIDEO_URL] })
    expect(badToken).toMatchObject({ ok: false, error: { code: 'invalid-arguments' } })
    const otherUrl = await call(byName(defs, 'collection_import_selected'), { previewToken: preview.previewToken, urls: ['https://www.douyin.com/video/999'] })
    expect(otherUrl).toMatchObject({ ok: false, error: { code: 'invalid-arguments' } })
    expect(e.service.data.entries).toHaveLength(0)
    // A creator link is previewed as unavailable, not as an empty list.
    const creator = await call(byName(defs, 'collection_preview_import'), { text: 'https://www.douyin.com/user/MS4wLjABAAAA' })
    const candidate = (creator.candidates as { kind: string; previewState: string; reason: string }[])[0]!
    expect(candidate.kind).toBe('creator')
    expect(candidate.previewState).toBe('unavailable')
    expect(candidate.reason).toContain('还不能读取博主主页视频列表')
  })

  it('search + paginated read + comments/note sections return sourced, bounded data', async () => {
    const e = await env()
    const defs = createCollectionToolDefinitions(e.service)
    const preview = await call(byName(defs, 'collection_preview_import'), { text: VIDEO_URL })
    const candidateUrl = (preview.candidates as { url: string }[])[0]!.url
    const imported = await call(byName(defs, 'collection_import_selected'), { previewToken: preview.previewToken, urls: [candidateUrl], note: '我的笔记词语' })
    const entryId = (imported.createdIds as string[])[0]!
    await waitFor(e)

    const search = await call(byName(defs, 'collection_search'), { query: '第二段文字' })
    expect(search).toMatchObject({ ok: true, total: 1 })
    const item = (search.items as { entryId: string; title: string; path: string[]; matches: { field: string; paragraphIndex?: number; snippet: string }[] }[])[0]!
    expect(item.entryId).toBe(entryId)
    expect(item.path).toEqual(['抖音', '测试博主', '未归类'])
    expect(item.matches[0]).toMatchObject({ field: 'transcript', paragraphIndex: 1 })
    expect(search.dataNotice).toContain('第三方')

    const emptyQuery = await call(byName(defs, 'collection_search'), { query: '  ' })
    expect(emptyQuery).toMatchObject({ ok: false, error: { code: 'invalid-arguments' } })

    const metadata = await call(byName(defs, 'collection_read_entry'), { id: entryId })
    expect(metadata).toMatchObject({ ok: true, section: 'metadata' })
    expect((metadata.metadata as { title: string }).title).toContain('测试视频')

    const firstPage = await call(byName(defs, 'collection_read_entry'), { id: entryId, section: 'transcript', offset: 0, limit: 1 })
    const page1 = firstPage.thirdPartyData as { paragraphText: { paragraphIndex: number; text: string }[]; sourceLabel: string }
    expect(page1.paragraphText).toHaveLength(1)
    expect(page1.paragraphText[0]!.paragraphIndex).toBe(0)
    expect(page1.sourceLabel).toContain('语音转写')
    expect(firstPage.pagination).toMatchObject({ offset: 0, limit: 1, nextOffset: 1 })
    expect(firstPage.notice).toContain('第三方')
    const secondPage = await call(byName(defs, 'collection_read_entry'), { id: entryId, section: 'transcript', offset: 1, limit: 1 })
    expect(secondPage.pagination).toMatchObject({ nextOffset: null })
    const beyond = await call(byName(defs, 'collection_read_entry'), { id: entryId, section: 'transcript', offset: 99, limit: 1 })
    expect((beyond.thirdPartyData as { paragraphText: unknown[] }).paragraphText).toEqual([])

    const comments = await call(byName(defs, 'collection_read_entry'), { id: entryId, section: 'comments' })
    expect(comments).toMatchObject({ ok: true, available: false, state: 'unsupported' })
    expect(String(comments.message)).toContain('没有可用的评论采集能力')
    expect(comments.notice).toContain('前十')

    const note = await call(byName(defs, 'collection_read_entry'), { id: entryId, section: 'note' })
    expect(note.note).toBe('我的笔记词语')

    const missing = await call(byName(defs, 'collection_read_entry'), { id: 'ent_missing' })
    expect(missing).toMatchObject({ ok: false, error: { code: 'not-found' } })
  })
})

describe('write confirmation and organize/refresh', () => {
  it('asks the Host confirmation only for this plugin’s write tools and describes the exact action', async () => {
    const e = await env()
    const defs = createCollectionToolDefinitions(e.service)
    const handler = createCollectionApprovalHandler(e.service)

    let passedThrough = false
    const readDecision = await handler({ name: 'collection_search', arguments: {} }, async () => {
      passedThrough = true
      return { kind: 'allow' }
    })
    expect(passedThrough).toBe(true)
    expect(readDecision).toEqual({ kind: 'allow' })

    let nextCalled = false
    const otherDecision = await handler({ name: 'bash', arguments: { command: 'rm -rf /' } }, async () => {
      nextCalled = true
      return { kind: 'allow' }
    })
    expect(nextCalled).toBe(true)
    expect(otherDecision).toEqual({ kind: 'allow' })

    const preview = await call(byName(defs, 'collection_preview_import'), { text: VIDEO_URL })
    const candidateUrl = (preview.candidates as { url: string }[])[0]!.url
    const args = { previewToken: preview.previewToken, urls: [candidateUrl], note: '想研究选题' }
    const decision = (await handler({ name: 'collection_import_selected', arguments: args }, async () => ({ kind: 'allow' }))) as {
      kind: string
      reason: string
      displayReason: { zh: string; en: string }
    }
    expect(decision.kind).toBe('ask')
    expect(decision.reason).toContain('导入 1 条收藏')
    expect(decision.reason).toContain('测试视频')
    expect(decision.reason).toContain(candidateUrl)
    expect(decision.reason).toContain('想研究选题')
    expect(decision.displayReason.zh).toBe(decision.reason)

    const imported = await call(byName(defs, 'collection_import_selected'), args)
    const entryId = (imported.createdIds as string[])[0]!
    await waitFor(e)
    const presentCall = byName(defs, 'collection_import_selected').presentCall!(args) as { card: string; title: string }
    expect(presentCall.title).toContain('导入 1 条收藏')

    const organizeArgs = { id: entryId, categoryName: '商业观察', starred: true }
    const organizeDecision = (await handler({ name: 'collection_organize', arguments: organizeArgs }, async () => ({ kind: 'allow' }))) as { kind: string; reason: string }
    expect(organizeDecision.kind).toBe('ask')
    expect(organizeDecision.reason).toContain('商业观察')
    expect(organizeDecision.reason).toContain('星标')
    const description = describeCollectionAction(e.service, 'collection_refresh', { id: entryId, parts: ['transcript'] })
    expect(description.reason).toContain('文字稿')
    expect(description.reason).toContain('保留已有')
    void defs
  })

  it('organize only changes the supplied fields and never overwrites an unmentioned note', async () => {
    const e = await env()
    const defs = createCollectionToolDefinitions(e.service)
    const preview = await call(byName(defs, 'collection_preview_import'), { text: VIDEO_URL })
    const candidateUrl = (preview.candidates as { url: string }[])[0]!.url
    const imported = await call(byName(defs, 'collection_import_selected'), { previewToken: preview.previewToken, urls: [candidateUrl], note: '原有笔记' })
    const entryId = (imported.createdIds as string[])[0]!
    await waitFor(e)

    const noChange = await call(byName(defs, 'collection_organize'), { id: entryId })
    expect(noChange).toMatchObject({ ok: false, error: { code: 'invalid-arguments' } })

    const organized = await call(byName(defs, 'collection_organize'), { id: entryId, categoryName: '内容方法', starred: true })
    expect(organized).toMatchObject({ ok: true, entryId })
    expect(organized.changed).toEqual(expect.arrayContaining(['categoryIds', 'starred']))
    let entry = e.service.data.entries[0]!
    expect(entry.categoryIds.length).toBeGreaterThan(0)
    expect(entry.categorySource).toBe('manual')
    expect(entry.starred).toBe(true)
    expect(entry.note).toBe('原有笔记')

    // A second call without note/starred must not reset them.
    const again = await call(byName(defs, 'collection_organize'), { id: entryId, categoryId: null })
    expect(again).toMatchObject({ ok: true })
    entry = e.service.data.entries[0]!
    expect(entry.categoryIds).toEqual([])
    expect(entry.starred).toBe(true)
    expect(entry.note).toBe('原有笔记')
    expect(e.service.data.categories).toHaveLength(1)

    // Setting a note replaces the whole note, on explicit instruction only.
    const withNote = await call(byName(defs, 'collection_organize'), { id: entryId, note: '新笔记' })
    expect(withNote).toMatchObject({ ok: true })
    expect(e.service.data.entries[0]!.note).toBe('新笔记')

    // No delete tool exists; organize refuses unknown ids cleanly.
    const missing = await call(byName(defs, 'collection_organize'), { id: 'ent_missing', starred: true })
    expect(missing).toMatchObject({ ok: false, error: { code: 'not-found' } })
  })

  it('organize sets several categories at once and the read tools expose every membership', async () => {
    const e = await env()
    const defs = createCollectionToolDefinitions(e.service)
    const preview = await call(byName(defs, 'collection_preview_import'), { text: VIDEO_URL })
    const candidateUrl = (preview.candidates as { url: string }[])[0]!.url
    const imported = await call(byName(defs, 'collection_import_selected'), { previewToken: preview.previewToken, urls: [candidateUrl] })
    const entryId = (imported.createdIds as string[])[0]!
    await waitFor(e)
    const a = await e.service.createCategory({ name: '工具测试甲' })
    const b = await e.service.createCategory({ name: '工具测试乙' })

    const organized = await call(byName(defs, 'collection_organize'), { id: entryId, categoryIds: [a.id, b.id] })
    expect(organized).toMatchObject({ ok: true, entryId })
    expect(organized.changed).toContain('categoryIds')
    expect(organized.after).toMatchObject({ categoryIds: [a.id, b.id] })
    expect(e.service.data.entries[0]!.categoryIds).toEqual([a.id, b.id])

    const meta = await call(byName(defs, 'collection_read_entry'), { id: entryId, section: 'metadata' })
    expect((meta.metadata as { categories: { id: string; name: string }[] }).categories).toEqual([
      { id: a.id, name: '工具测试甲' },
      { id: b.id, name: '工具测试乙' },
    ])
    const search = await call(byName(defs, 'collection_search'), { query: '工具测试乙' })
    expect((search.items as { entryId: string; categoryIds: string[] }[])[0]).toMatchObject({
      entryId,
      categoryIds: [a.id, b.id],
    })
    const description = describeCollectionAction(e.service, 'collection_organize', { id: entryId, categoryIds: [a.id, b.id] })
    expect(description.reason).toContain('工具测试甲')
    expect(description.reason).toContain('工具测试乙')
    expect(description.reason).toContain('完整替换')

    // categoryNames is a complete replacement and creates missing categories.
    const byNameResult = await call(byName(defs, 'collection_organize'), {
      id: entryId,
      categoryNames: ['工具测试甲', '工具测试新分类'],
    })
    expect(byNameResult).toMatchObject({ ok: true })
    expect(byNameResult.createdCategories).toEqual(['工具测试新分类'])
    const afterNames = e.service.data.entries[0]!.categoryIds
    expect(afterNames).toHaveLength(2)
    expect(afterNames).toContain(a.id)
    expect(e.service.data.categories.find((category) => category.id === afterNames[1])?.name).toBe('工具测试新分类')

    // Mixing the new multi-category fields with legacy single-category fields is rejected.
    const conflict = await call(byName(defs, 'collection_organize'), {
      id: entryId,
      categoryIds: [a.id],
      categoryId: b.id,
    })
    expect(conflict).toMatchObject({ ok: false, error: { code: 'invalid-arguments' } })
    expect(e.service.data.entries[0]!.categoryIds).toEqual(afterNames)
  })

  it('refresh is gated and creates a background task for the specified parts only', async () => {
    const e = await env()
    const defs = createCollectionToolDefinitions(e.service)
    const preview = await call(byName(defs, 'collection_preview_import'), { text: VIDEO_URL })
    const candidateUrl = (preview.candidates as { url: string }[])[0]!.url
    const imported = await call(byName(defs, 'collection_import_selected'), { previewToken: preview.previewToken, urls: [candidateUrl] })
    const entryId = (imported.createdIds as string[])[0]!
    await waitFor(e)

    const handler = createCollectionApprovalHandler(e.service)
    const decision = (await handler({ name: 'collection_refresh', arguments: { id: entryId, parts: ['info'] } }, async () => ({ kind: 'allow' }))) as { kind: string; reason: string }
    expect(decision.kind).toBe('ask')
    expect(decision.reason).toContain('视频信息')

    const refreshed = await call(byName(defs, 'collection_refresh'), { id: entryId, parts: ['info'] })
    expect(refreshed).toMatchObject({ ok: true, entryId })
    const taskId = refreshed.taskId as string
    const task = e.service.data.tasks.find((t) => t.id === taskId)!
    expect(task.steps.map((s) => s.key)).toEqual(['fetch-info'])
    await waitFor(e)
    expect(e.service.data.tasks.find((t) => t.id === taskId)?.state).toBe('succeeded')

    const badParts = await call(byName(defs, 'collection_refresh'), { id: entryId, parts: ['delete'] })
    expect(badParts).toMatchObject({ ok: false, error: { code: 'invalid-arguments' } })
    const missing = await call(byName(defs, 'collection_refresh'), { id: 'ent_missing' })
    expect(missing).toMatchObject({ ok: false, error: { code: 'not-found' } })
  })
})
