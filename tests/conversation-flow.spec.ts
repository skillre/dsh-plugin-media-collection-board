import { describe, expect, it, vi } from 'vitest'
import { openNativeConversation, sessionIdFromWorkspaceAttachFailure } from '../src/client/conversation.js'
import type { CollectionApi } from '../src/client/api.js'
import type { SessionsLike, UiWorkspaceLike } from '../src/client/contracts.js'
import type { ConversationScope, PrepareConversationWorkspaceResponse } from '../src/types.js'

const scope: ConversationScope = { kind: 'entry', entryId: 'e1' }

function baseApi(overrides: Partial<CollectionApi> = {}): CollectionApi {
  return {
    conversationContext: vi.fn(async () => ({
      title: '分析 · 测试视频',
      card: 'card',
      openingMessage: '分析这条视频。',
      completeness: 'ok',
    })),
    prepareConversationWorkspace: vi.fn(async (): Promise<PrepareConversationWorkspaceResponse> => ({
      bound: true,
      preparationId: 'prep-1',
      title: '分析 · 测试视频',
      scope,
      workDirectory: { root: '/tmp/root', relativePath: '收藏看板/来源/douyin/小Lin说--c1/商业观察--cat1' },
      cwd: '/tmp/root/收藏看板/来源/douyin/小Lin说--c1/商业观察--cat1',
      mode: 'workspace',
      workspaceId: 'ws-1',
      workspaceTitle: '收藏 · 抖音 / 小Lin说 / 商业观察',
    })),
    linkConversation: vi.fn(async () => ({ link: { id: 'link-1' } as never })),
    ...overrides,
  } as unknown as CollectionApi
}

function baseSessions(createImpl?: SessionsLike['create']): SessionsLike {
  const prompt = vi.fn(async () => ({ ok: true as const, value: { accepted: true as const } }))
  return {
    create: vi.fn(createImpl ?? (async () => 'session-1')),
    using: vi.fn(async (_target, _options, operation) => {
      return operation({
        sessionId: 'session-1',
        ready: Promise.resolve(),
        binding: { session: { prompt } },
        release: () => undefined,
      })
    }),
  }
}

describe('openNativeConversation — prepared working directory', () => {
  it('prepares first, creates with workspaceId (not cwd), links with the Host token, then prompts and opens', async () => {
    const events: string[] = []
    const api = baseApi()
    ;(api.conversationContext as ReturnType<typeof vi.fn>).mockImplementation(async () => {
      events.push('context')
      return { title: '分析 · 测试视频', card: 'card', openingMessage: '分析这条视频。', completeness: 'ok' }
    })
    ;(api.prepareConversationWorkspace as ReturnType<typeof vi.fn>).mockImplementation(async () => {
      events.push('prepare')
      return {
        bound: true,
        preparationId: 'prep-1',
        title: '分析 · 测试视频',
        scope,
        workDirectory: { root: '/tmp/root', relativePath: '收藏看板/x' },
        cwd: '/tmp/root/收藏看板/x',
        mode: 'workspace',
        workspaceId: 'ws-1',
        workspaceTitle: '收藏 · 测试',
      }
    })
    ;(api.linkConversation as ReturnType<typeof vi.fn>).mockImplementation(async (req: unknown) => {
      events.push('link')
      expect(req).toEqual({ sessionId: 'session-1', preparationId: 'prep-1' })
      return { link: { id: 'link-1' } }
    })
    const sessions = baseSessions(async (opts) => {
      events.push('create')
      expect(opts).toEqual({ workspaceId: 'ws-1' })
      return 'session-1'
    })
    const prompt = vi.fn(async () => {
      events.push('prompt')
      return { ok: true as const, value: { accepted: true as const } }
    })
    sessions.using = vi.fn(async (_target, _options, operation) => {
      return operation({
        sessionId: 'session-1',
        ready: Promise.resolve(),
        binding: { session: { prompt } },
        release: () => undefined,
      })
    })
    const uiWorkspace: UiWorkspaceLike = {
      openSession: vi.fn(() => {
        events.push('open')
      }),
    }

    const result = await openNativeConversation({
      api,
      sessions,
      uiWorkspace,
      context: { entryId: 'e1' },
      scope,
      mode: 'analyze',
    })
    expect(events).toEqual(['context', 'prepare', 'create', 'link', 'prompt', 'open'])
    expect(result).toMatchObject({ sessionId: 'session-1', title: '分析 · 测试视频', opened: true })
    expect(result.notice).toBeUndefined()
  })

  it('keeps a session named by a workspace-attach failure, links it and reports the missing grouping', async () => {
    const api = baseApi()
    const error = {
      rpcError: {
        code: 'session/workspace-attach-failed',
        message: 'attach failed',
        details: { sessionId: 'session-attached', workspaceId: 'ws-1' },
      },
    }
    expect(sessionIdFromWorkspaceAttachFailure(error)).toBe('session-attached')
    const sessions = baseSessions(async () => {
      throw error
    })
    const uiWorkspace: UiWorkspaceLike = { openSession: vi.fn() }
    const result = await openNativeConversation({
      api,
      sessions,
      uiWorkspace,
      context: { entryId: 'e1' },
      scope,
      mode: 'ask',
    })
    expect(result.sessionId).toBe('session-attached')
    expect(result.notice).toContain('未加入 DSH 工作区分组')
    expect(api.linkConversation).toHaveBeenCalledWith({ sessionId: 'session-attached', preparationId: 'prep-1' })
    expect(sessions.using).not.toHaveBeenCalled() // ask mode sends no opening message
    expect(uiWorkspace.openSession).toHaveBeenCalledWith('session-attached')
  })

  it('uses cwd when the user-deleted workspace path is prepared as an ungrouped conversation', async () => {
    const api = baseApi({
      prepareConversationWorkspace: vi.fn(async (): Promise<PrepareConversationWorkspaceResponse> => ({
        bound: true,
        preparationId: 'prep-cwd',
        title: '分析 · 测试视频',
        scope,
        workDirectory: { root: '/tmp/root', relativePath: '收藏看板/x' },
        cwd: '/tmp/root/收藏看板/x',
        mode: 'cwd',
        workspaceTitle: '收藏 · 测试',
        notice: '该目录的 DSH 工作区登记已被移除。',
      })),
    })
    const sessions = baseSessions(async (opts) => {
      expect(opts).toEqual({ cwd: '/tmp/root/收藏看板/x' })
      return 'session-cwd'
    })
    const result = await openNativeConversation({
      api,
      sessions,
      context: { entryId: 'e1' },
      scope,
      mode: 'analyze',
    })
    expect(result.sessionId).toBe('session-cwd')
    expect(result.notice).toContain('工作区登记已被移除')
    expect(api.linkConversation).toHaveBeenCalledWith({ sessionId: 'session-cwd', preparationId: 'prep-cwd' })
  })

  it('keeps the legacy association shape when no working directory is bound', async () => {
    const api = baseApi({
      prepareConversationWorkspace: vi.fn(async (): Promise<PrepareConversationWorkspaceResponse> => ({ bound: false })),
    })
    const sessions = baseSessions(async (opts) => {
      expect(opts).toEqual({})
      return 'session-default'
    })
    const result = await openNativeConversation({
      api,
      sessions,
      context: { entryId: 'e1' },
      scope,
      mode: 'analyze',
    })
    expect(result.sessionId).toBe('session-default')
    expect(api.linkConversation).toHaveBeenCalledWith({
      sessionId: 'session-default',
      scope,
      title: '分析 · 测试视频',
    })
  })

  it('creates no session when preparing the working directory fails', async () => {
    const api = baseApi({
      prepareConversationWorkspace: vi.fn(async () => {
        throw new Error('工作目录不可写')
      }),
    })
    const sessions = baseSessions()
    await expect(
      openNativeConversation({ api, sessions, context: { entryId: 'e1' }, scope, mode: 'analyze' }),
    ).rejects.toThrow('工作目录不可写')
    expect(sessions.create).not.toHaveBeenCalled()
    expect(api.linkConversation).not.toHaveBeenCalled()
  })
})

