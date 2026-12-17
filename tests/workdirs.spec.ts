import { afterEach, describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ServiceError } from '../src/service.js'
import type { CollectionScope, ConversationScope, Entry } from '../src/types.js'
import {
  WorkdirError,
  resolveConversationNode,
  validateConversationWorkspaceRoot,
  type ConversationWorkspaceRegistry,
} from '../src/workdirs.js'
import { makeTestEnv, type TestEnv } from './helpers.js'

const cleanups: (() => Promise<void>)[] = []
afterEach(async () => {
  while (cleanups.length > 0) await (cleanups.pop() as () => Promise<void>)()
})

class FakeWorkspaceRegistry implements ConversationWorkspaceRegistry {
  records: { id: string; path: string; title?: string }[] = []
  createCalls = 0

  async resolveByPath(path: string): Promise<{ id: string; path: string; title?: string } | undefined> {
    return this.records.find((item) => item.path === path)
  }

  async create(path: string, title?: string): Promise<{ id: string; path: string; title?: string }> {
    const existing = await this.resolveByPath(path)
    if (existing !== undefined) return existing
    this.createCalls += 1
    const record = { id: `ws-${this.createCalls}`, path, ...(title !== undefined ? { title } : {}) }
    this.records.push(record)
    return record
  }

  removePath(path: string): void {
    this.records = this.records.filter((item) => item.path !== path)
  }

  addExisting(path: string, id: string): void {
    if (!this.records.some((item) => item.path === path)) this.records.push({ id, path })
  }
}

function entryOf(overrides: Partial<Entry> & { id: string }): Entry {
  return {
    platform: 'douyin',
    url: `https://www.douyin.com/video/${overrides.id}`,
    canonicalKey: `video:douyin:${overrides.id}`,
    title: '测试视频',
    collectedAt: '2026-12-14T13:00:00.000Z',
    updatedAt: '2026-12-14T13:00:00.000Z',
    categoryIds: [],
    categorySource: 'manual',
    tags: [],
    removedTags: [],
    starred: false,
    note: '',
    status: { info: 'ready', transcript: 'ready', comments: 'ready' },
    commentSnapshots: [],
    sourceStatus: 'resolved',
    importSource: 'single',
    ...overrides,
  }
}

async function seedLibrary(
  env: TestEnv,
  registry: FakeWorkspaceRegistry,
): Promise<{ root: string }> {
  await env.store.mutate((draft) => {
    draft.creators.push({
      id: 'c1',
      platform: 'douyin',
      platformId: 'p-c1',
      name: '小Lin说',
      order: 0,
      createdAt: '2026-12-14T13:00:00.000Z',
      updatedAt: '2026-12-14T13:00:00.000Z',
    })
    draft.categories.push({
      id: 'cat1',
      name: '商业观察',
      order: 0,
      createdAt: '2026-12-14T13:00:00.000Z',
      updatedAt: '2026-12-14T13:00:00.000Z',
    })
    draft.entries.push(entryOf({ id: 'e1', creatorId: 'c1', categoryIds: ['cat1'] }))
  })
  env.runtime.getWorkspaceRegistry = () => registry
  const root = await realpath(await mkdtemp(join(tmpdir(), 'mcb-workdir-')))
  cleanups.push(async () => {
    await rm(root, { recursive: true, force: true })
  })
  return { root }
}

async function setup(): Promise<{ env: TestEnv; registry: FakeWorkspaceRegistry; root: string }> {
  const env = await makeTestEnv()
  cleanups.push(env.cleanup)
  const registry = new FakeWorkspaceRegistry()
  const { root } = await seedLibrary(env, registry)
  return { env, registry, root }
}

describe('conversation directory planning', () => {
  const data = {
    entries: [
      entryOf({ id: 'e1', creatorId: 'c1', categoryIds: ['cat1'] }),
      entryOf({ id: 'e2', creatorId: 'missing-creator', categoryIds: ['missing-cat'] }),
    ],
    creators: [
      {
        id: 'c1',
        platform: 'douyin',
        platformId: 'p1',
        name: '小Lin说',
        order: 0,
        createdAt: '2026-12-14T13:00:00.000Z',
        updatedAt: '2026-12-14T13:00:00.000Z',
      },
    ],
    categories: [
      {
        id: 'cat1',
        name: '商业观察',
        order: 0,
        createdAt: '2026-12-14T13:00:00.000Z',
        updatedAt: '2026-12-14T13:00:00.000Z',
      },
    ],
  }

  it('maps entries, channels, creators, categories and tags to stable node keys', () => {
    const entry = resolveConversationNode(data, { kind: 'entry', entryId: 'e1' })
    expect(entry.nodeKey).toBe('entry-scope:douyin:c1:cat1')
    expect(entry.relativePath.startsWith('收藏看板/来源/douyin/小Lin说--')).toBe(true)
    expect(entry.relativePath).toContain('/商业观察--')
    expect(entry.workspaceTitle).toBe('收藏 · 抖音 / 小Lin说 / 商业观察')

    const creator = resolveConversationNode(data, { kind: 'collection', scope: { kind: 'creator', creatorId: 'c1' } })
    expect(creator.nodeKey).toBe('creator:douyin:c1')
    expect(creator.relativePath).toBe(entry.relativePath.split('/').slice(0, 4).join('/'))

    const category = resolveConversationNode(data, {
      kind: 'collection',
      scope: { kind: 'category', categoryId: 'cat1' },
    })
    expect(category.nodeKey).toBe('category:cat1')
    expect(category.relativePath.startsWith('收藏看板/分类/商业观察--')).toBe(true)

    const all = resolveConversationNode(data, { kind: 'collection', scope: { kind: 'all' } })
    expect(all.relativePath).toBe('收藏看板')
    expect(all.nodeKey).toBe('all')
  })

  it('uses the first assigned category as the primary folder for a multi-category entry', () => {
    const multi = {
      ...data,
      entries: [entryOf({ id: 'e4', creatorId: 'c1', categoryIds: ['cat2', 'cat1'] })],
      categories: [
        ...data.categories,
        { ...data.categories[0]!, id: 'cat2', name: '内容方法', order: 1 },
      ],
    }
    const node = resolveConversationNode(multi, { kind: 'entry', entryId: 'e4' })
    expect(node.nodeKey).toBe('entry-scope:douyin:c1:cat2')
    expect(node.relativePath).toContain('/内容方法--')
    expect(node.relativePath).not.toContain('/商业观察--')
    expect(node.label).toBe('抖音 / 小Lin说 / 内容方法')
  })

  it('removes tag conditions from the directory and does not put entry IDs into unresolved folders', () => {
    const tagScope: CollectionScope = {
      kind: 'tag',
      tagIds: ['tag-a', 'tag-b'],
      tagMatch: 'all',
      range: { kind: 'channel', platform: 'douyin' },
    }
    const tagged = resolveConversationNode(data, { kind: 'collection', scope: tagScope })
    const channel = resolveConversationNode(data, { kind: 'collection', scope: { kind: 'channel', platform: 'douyin' } })
    expect(tagged.relativePath).toBe(channel.relativePath)
    expect(tagged.nodeKey).toBe(channel.nodeKey)

    const unresolvedEntry = resolveConversationNode(data, { kind: 'entry', entryId: 'e2' })
    expect(unresolvedEntry.nodeKey).toBe('entry-scope:douyin:unresolved:uncategorized')
    expect(unresolvedEntry.relativePath).toBe('收藏看板/来源/douyin/未识别博主/未归类')
    expect(unresolvedEntry.relativePath).not.toContain('e2')
    expect(unresolvedEntry.relativePath).not.toContain('missing-creator')

    const uncategorized = resolveConversationNode(data, {
      kind: 'collection',
      scope: { kind: 'uncategorized' },
    })
    expect(uncategorized.relativePath).toBe('收藏看板/分类/未归类')
  })

  it('keeps entries with a known creator but missing category under that creator in 未归类', () => {
    const dataWithPartial = {
      ...data,
      entries: [entryOf({ id: 'e3', creatorId: 'c1', categoryIds: ['gone'] })],
    }
    const node = resolveConversationNode(dataWithPartial, { kind: 'entry', entryId: 'e3' })
    expect(node.nodeKey).toBe('entry-scope:douyin:c1:uncategorized')
    expect(node.relativePath).toContain('/小Lin说--')
    expect(node.relativePath.endsWith('/未归类')).toBe(true)
  })

  it('distinguishes two same-looking nodes by stable id and rejects invalid scopes', () => {
    const second = {
      ...data,
      categories: [...data.categories, { ...data.categories[0]!, id: 'cat2' }],
    }
    const one = resolveConversationNode(second, { kind: 'collection', scope: { kind: 'category', categoryId: 'cat1' } })
    const two = resolveConversationNode(second, { kind: 'collection', scope: { kind: 'category', categoryId: 'cat2' } })
    expect(one.relativePath).not.toBe(two.relativePath)
    expect(one.nodeKey).not.toBe(two.nodeKey)
    expect(() =>
      resolveConversationNode(data, { kind: 'collection', scope: { kind: 'category', categoryId: 'deleted' } }),
    ).toThrow(WorkdirError)
  })
})

describe('binding and preparing a workspace', () => {
  it('validates the bound root and refuses the plugin data dir or relative paths', async () => {
    const { env } = await setup()
    await expect(env.service.bindConversationWorkspace({ root: 'relative/path' })).rejects.toBeInstanceOf(ServiceError)
    await expect(env.service.bindConversationWorkspace({ root: env.dataDir })).rejects.toBeInstanceOf(ServiceError)
    await expect(validateConversationWorkspaceRoot('', env.dataDir)).rejects.toBeInstanceOf(WorkdirError)
  })

  it('is a no-op when unbound, then materializes a directory and attaches a prepared conversation', async () => {
    const { env, registry, root } = await setup()
    const scope: ConversationScope = { kind: 'entry', entryId: 'e1' }
    expect(await env.service.prepareConversationWorkspace({ scope })).toEqual({ bound: false })

    const bound = await env.service.bindConversationWorkspace({ root })
    expect(bound.workspace?.root).toBe(root)

    const prepared = await env.service.prepareConversationWorkspace({ scope })
    expect(prepared.bound).toBe(true)
    if (!prepared.bound) throw new Error('expected bound preparation')
    expect(prepared.mode).toBe('workspace')
    expect(prepared.workspaceId).toBe('ws-1')
    expect(prepared.workspaceTitle).toBe('收藏 · 抖音 / 小Lin说 / 商业观察')
    expect(prepared.cwd.startsWith(join(root, '收藏看板', '来源', 'douyin'))).toBe(true)
    expect(existsSync(prepared.cwd)).toBe(true)
    expect(registry.createCalls).toBe(1)
    expect(registry.records[0]?.path).toBe(prepared.cwd)

    const linked = await env.service.linkConversation({ sessionId: 's1', preparationId: prepared.preparationId })
    expect(linked.link.scope).toEqual(scope)
    expect(linked.link.workDirectory).toEqual({ root, relativePath: prepared.workDirectory.relativePath })
    expect((await env.service.getConversationLink({ sessionId: 's1' })).link?.id).toBe(linked.link.id)

    // A retry with the same preparation/session is idempotent.
    const repeated = await env.service.linkConversation({ sessionId: 's1', preparationId: prepared.preparationId })
    expect(repeated.link.id).toBe(linked.link.id)
    await expect(
      env.service.linkConversation({ sessionId: 's2', preparationId: prepared.preparationId }),
    ).rejects.toBeInstanceOf(ServiceError)
  })

  it('reuses one workspace and one directory for a node, then creates one for a new node', async () => {
    const { env, registry, root } = await setup()
    await env.service.bindConversationWorkspace({ root })
    const a = await env.service.prepareConversationWorkspace({ scope: { kind: 'entry', entryId: 'e1' } })
    const b = await env.service.prepareConversationWorkspace({ scope: { kind: 'entry', entryId: 'e1' } })
    if (!a.bound || !b.bound) throw new Error('bound expected')
    expect(a.cwd).toBe(b.cwd)
    expect(registry.createCalls).toBe(1)
    const creator = await env.service.prepareConversationWorkspace({
      scope: { kind: 'collection', scope: { kind: 'creator', creatorId: 'c1' } },
    })
    if (!creator.bound) throw new Error('bound expected')
    expect(creator.cwd).not.toBe(a.cwd)
    expect(registry.createCalls).toBe(2)
  })

  it('respects a user-deleted workspace and adopts a workspace manually re-added at the path', async () => {
    const { env, registry, root } = await setup()
    await env.service.bindConversationWorkspace({ root })
    const scope: ConversationScope = { kind: 'entry', entryId: 'e1' }
    const first = await env.service.prepareConversationWorkspace({ scope })
    if (!first.bound) throw new Error('bound expected')
    await env.service.linkConversation({ sessionId: 's1', preparationId: first.preparationId })
    registry.removePath(first.cwd)

    const cwdOnly = await env.service.prepareConversationWorkspace({ scope })
    if (!cwdOnly.bound) throw new Error('bound expected')
    expect(cwdOnly.mode).toBe('cwd')
    expect(cwdOnly.workspaceId).toBeUndefined()
    expect(cwdOnly.notice).toContain('工作区登记已被移除')
    expect(cwdOnly.cwd).toBe(first.cwd)
    expect(registry.createCalls).toBe(1)

    registry.addExisting(first.cwd, 'ws-manual')
    const readded = await env.service.prepareConversationWorkspace({ scope })
    if (!readded.bound) throw new Error('bound expected')
    expect(readded.mode).toBe('workspace')
    expect(readded.workspaceId).toBe('ws-manual')
    expect(registry.createCalls).toBe(1)
  })

  it('keeps links on the old root when rebinding and rejects stale preparations', async () => {
    const { env, registry, root } = await setup()
    const secondRoot = await realpath(await mkdtemp(join(tmpdir(), 'mcb-workdir-2-')))
    cleanups.push(async () => {
      await rm(secondRoot, { recursive: true, force: true })
    })
    await env.service.bindConversationWorkspace({ root })
    const scope: ConversationScope = { kind: 'entry', entryId: 'e1' }
    const linkedPrep = await env.service.prepareConversationWorkspace({ scope })
    const pending = await env.service.prepareConversationWorkspace({ scope })
    if (!linkedPrep.bound || !pending.bound) throw new Error('bound expected')
    const linked = await env.service.linkConversation({ sessionId: 's1', preparationId: linkedPrep.preparationId })

    await env.service.bindConversationWorkspace({ root: secondRoot })
    await expect(
      env.service.linkConversation({ sessionId: 's2', preparationId: pending.preparationId }),
    ).rejects.toBeInstanceOf(ServiceError)
    expect((await env.service.getConversationLink({ sessionId: 's1' })).link?.workDirectory?.root).toBe(root)
    const after = await env.service.prepareConversationWorkspace({ scope })
    if (!after.bound) throw new Error('bound expected')
    expect(after.workDirectory.root).toBe(secondRoot)
    expect(after.cwd.startsWith(secondRoot)).toBe(true)
    expect(linked.link.workDirectory?.root).toBe(root)
    expect(registry.records.length).toBeGreaterThanOrEqual(2)
  })

  it('clears the binding without deleting directories, links or workspaces', async () => {
    const { env, registry, root } = await setup()
    await env.service.bindConversationWorkspace({ root })
    const prepared = await env.service.prepareConversationWorkspace({ scope: { kind: 'entry', entryId: 'e1' } })
    if (!prepared.bound) throw new Error('bound expected')
    await env.service.linkConversation({ sessionId: 's1', preparationId: prepared.preparationId })
    await env.service.clearConversationWorkspace()
    expect(env.service.data.settings.conversationWorkspace).toBeUndefined()
    expect(existsSync(prepared.cwd)).toBe(true)
    expect(registry.records).toHaveLength(1)
    expect((await env.service.getConversationLink({ sessionId: 's1' })).link?.workDirectory?.root).toBe(root)
    expect(await env.service.prepareConversationWorkspace({ scope: { kind: 'entry', entryId: 'e1' } })).toEqual({ bound: false })
  })
})

describe('workdir path safety helpers', () => {
  it('rejects traversal segments and symlinks when materializing', async () => {
    const root = await mkdtemp(join(tmpdir(), 'mcb-workdir-safety-'))
    cleanups.push(async () => {
      await rm(root, { recursive: true, force: true })
    })
    await expect(envEnsure(root, '收藏看板/../outside')).rejects.toBeInstanceOf(WorkdirError)
    await expect(envEnsure(root, 'elsewhere/x')).rejects.toBeInstanceOf(WorkdirError)
  })
})

async function envEnsure(root: string, path: string): Promise<string> {
  const { ensureConversationDirectory } = await import('../src/workdirs.js')
  return ensureConversationDirectory(root, path)
}
