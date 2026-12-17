import { afterEach, describe, expect, it } from 'vitest'
import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createCollectionRoute } from '../src/transport.js'
import { importOne, makeTestEnv, waitFor, type TestEnv } from './helpers.js'

const URL = 'http://127.0.0.1:9999/api/media-collection'
const cleanups: (() => Promise<void>)[] = []
afterEach(async () => {
  while (cleanups.length > 0) await (cleanups.pop() as () => Promise<void>)()
})
async function env(): Promise<TestEnv> {
  const created = await makeTestEnv()
  cleanups.push(created.cleanup)
  return created
}

function envelope(payload: unknown, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { type: 'client-request', rpcId: 'rpc-1', method: 'media-collection', payload, ...overrides }
}

async function post(
  route: ReturnType<typeof createCollectionRoute>,
  body: unknown,
  init: { contentType?: string; method?: string } = {},
): Promise<{ status: number; json: Record<string, unknown> }> {
  const request = new Request(URL, {
    method: init.method ?? 'POST',
    headers: { 'content-type': init.contentType ?? 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
  const response = await route.fetch(request)
  const text = await response.text()
  let json: Record<string, unknown> = {}
  try {
    json = JSON.parse(text) as Record<string, unknown>
  } catch {
    // non-JSON error bodies (404/415/400) are checked by status only
  }
  return { status: response.status, json }
}

describe('collection transport', () => {
  it('registers the exact POST route and returns the success envelope', async () => {
    const e = await env()
    const route = createCollectionRoute(e.service)
    expect(route.path).toBe('/api/media-collection')
    expect(route.methods).toEqual(['POST'])
    expect(route.requestBody).toBe('buffered')

    await importOne(e)
    await waitFor(e)
    const { status, json } = await post(route, envelope({ action: 'snapshot' }))
    expect(status).toBe(200)
    expect(json).toMatchObject({ type: 'server-response', rpcId: 'rpc-1', result: { ok: true } })
    const value = (json.result as { value: Record<string, unknown> }).value
    expect(Array.isArray(value.entries)).toBe(true)
    expect((value.entries as unknown[]).length).toBe(1)
    expect(JSON.stringify(json)).not.toContain('test-key')
  })

  it('dispatches getEntry and confirms that a deleted entry is reported as null', async () => {
    const e = await env()
    const route = createCollectionRoute(e.service)
    const { entryId } = await importOne(e)
    await waitFor(e)
    const found = await post(route, envelope({ action: 'getEntry', id: entryId }))
    expect(((found.json.result as { ok: true; value: { detail: { entry: { id: string } } } }).value.detail.entry.id)).toBe(entryId)
    const missing = await post(route, envelope({ action: 'getEntry', id: 'ent_missing' }))
    expect((missing.json.result as { ok: true; value: { detail: null } }).value.detail).toBeNull()
  })

  it('accepts a multi-category updateEntry payload over the route', async () => {
    const e = await env()
    const route = createCollectionRoute(e.service)
    const { entryId } = await importOne(e)
    await waitFor(e)
    const a = await e.service.createCategory({ name: '商业观察' })
    const b = await e.service.createCategory({ name: '内容方法' })
    const updated = await post(
      route,
      envelope({ action: 'updateEntry', id: entryId, patch: { categoryIds: [a.id, b.id] } }),
    )
    expect(updated.status).toBe(200)
    const updatedResult = updated.json.result as { ok: true; value: { entry: { categoryIds: string[] } } }
    expect(updatedResult.ok).toBe(true)
    expect(updatedResult.value.entry.categoryIds).toEqual([a.id, b.id])

    const detail = await post(route, envelope({ action: 'getEntry', id: entryId }))
    const detailResult = detail.json.result as {
      ok: true
      value: { detail: { categories: { id: string; name: string }[] } }
    }
    expect(detailResult.value.detail.categories.map((category) => category.name)).toEqual(['商业观察', '内容方法'])

    const malformed = await post(
      route,
      envelope({ action: 'updateEntry', id: entryId, patch: { categoryIds: 'not-an-array' } }),
    )
    expect((malformed.json.result as { ok: false; error: { code: string } }).error.code).toBe(
      'media-collection/invalid-request',
    )
  })

  it('rejects malformed envelopes, wrong method, wrong content type and invalid payloads', async () => {
    const e = await env()
    const route = createCollectionRoute(e.service)
    const badEnvelope = await post(route, { type: 'nope', rpcId: 'r', method: 'media-collection', payload: {} })
    expect((badEnvelope.json.result as { ok: false; error: { code: string } }).error.code).toBe('media-collection/invalid-request')

    const wrongMethod = await post(route, envelope({ action: 'snapshot' }, { method: 'other' }))
    expect((wrongMethod.json.result as { ok: false; error: { code: string } }).error.code).toBe('media-collection/invalid-request')

    const wrongContent = await post(route, envelope({ action: 'snapshot' }), { contentType: 'text/plain' })
    expect(wrongContent.status).toBe(415)

    const unknownAction = await post(route, envelope({ action: 'dropDatabase' }))
    expect((unknownAction.json.result as { ok: false; error: { code: string } }).error.code).toBe('media-collection/invalid-request')

    const invalidPayload = await post(route, envelope({ action: 'confirmImport', picks: [] }))
    expect((invalidPayload.json.result as { ok: false; error: { code: string } }).error.code).toBe('media-collection/invalid-request')

    const missingId = await post(route, envelope({ action: 'getEntry' }))
    expect((missingId.json.result as { ok: false; error: { code: string } }).error.code).toBe('media-collection/invalid-request')

    const notJson = await post(route, 'not json')
    expect(notJson.status).toBe(400)
  })

  it('maps ServiceError to a stable error code with a hint and never leaks internals', async () => {
    const e = await env()
    const route = createCollectionRoute(e.service)
    const missing = await post(route, envelope({ action: 'deleteEntry', id: 'ent_nope' }))
    const result = missing.json.result as { ok: false; error: { code: string; message: string; details: { hint?: string; category?: string } } }
    expect(result.ok).toBe(false)
    expect(result.error.code).toBe('media-collection/not-found')
    expect(result.error.message).toContain('没有找到')
    expect(result.error.details.category).toBe('not-found')

    // An unexpected Host error is returned as a generic internal error.
    const exploding = { snapshot: async () => { throw new Error('SECRET internal stack detail') } } as never
    const internalRoute = createCollectionRoute(exploding)
    const internal = await post(internalRoute, envelope({ action: 'snapshot' }))
    const internalResult = internal.json.result as { ok: false; error: { code: string; message: string } }
    expect(internalResult.error.code).toBe('media-collection/internal')
    expect(JSON.stringify(internal.json)).not.toContain('SECRET')
  })

  it('runs a full preview → confirm → task → list flow through the route', async () => {
    const e = await env()
    const route = createCollectionRoute(e.service)
    const preview = await post(route, envelope({ action: 'previewImport', text: '看看这个 https://www.douyin.com/video/7000000000000000001 吧' }))
    const previewValue = (preview.json.result as { ok: true; value: { candidates: { url: string; title?: string; videoId?: string }[] } }).value
    expect(previewValue.candidates).toHaveLength(1)
    const candidate = previewValue.candidates[0]!
    const confirm = await post(
      route,
      envelope({
        action: 'confirmImport',
        picks: [{ url: candidate.url, kind: 'video', videoId: candidate.videoId, title: candidate.title }],
        note: '为什么收藏',
        requestId: 'transport-test-1',
      }),
    )
    const confirmed = (confirm.json.result as { ok: true; value: { createdIds: string[]; taskIds: string[] } }).value
    expect(confirmed.createdIds).toHaveLength(1)
    await waitFor(e)
    const snapshot = await post(route, envelope({ action: 'snapshot' }))
    const snapValue = (snapshot.json.result as { ok: true; value: { entries: { id: string; status: { transcript: string } }[] } }).value
    expect(snapValue.entries[0]!.status.transcript).toBe('ready')
    const tasks = await post(route, envelope({ action: 'snapshot' }))
    const taskList = (tasks.json.result as { ok: true; value: { tasks: { state: string }[] } }).value.tasks
    expect(taskList[0]!.state).toBe('succeeded')
  })

  it('binds, prepares and links a collection conversation through the exact route', async () => {
    const e = await env()
    const root = await realpath(await mkdtemp(join(tmpdir(), 'mcb-transport-workdir-')))
    cleanups.push(async () => {
      await rm(root, { recursive: true, force: true })
    })
    const workspaces = new Map<string, { id: string; path: string; title?: string }>()
    e.runtime.getWorkspaceRegistry = () => ({
      async resolveByPath(path: string) {
        return [...workspaces.values()].find((item) => item.path === path)
      },
      async create(path: string, title?: string) {
        const existing = [...workspaces.values()].find((item) => item.path === path)
        if (existing) return existing
        const made = { id: `ws-${workspaces.size + 1}`, path, ...(title ? { title } : {}) }
        workspaces.set(made.id, made)
        return made
      },
    })
    const route = createCollectionRoute(e.service)
    const { entryId } = await importOne(e)
    await waitFor(e)

    const bound = await post(route, envelope({ action: 'bindConversationWorkspace', root }))
    expect((bound.json.result as { ok: true; value: { workspace: { root: string } } }).value.workspace.root).toBe(root)

    const scope = { kind: 'entry', entryId }
    const prepared = await post(route, envelope({ action: 'prepareConversationWorkspace', scope }))
    const value = (prepared.json.result as {
      ok: true
      value: { bound: true; preparationId: string; workspaceId?: string; cwd: string; mode: string }
    }).value
    expect(value.bound).toBe(true)
    expect(value.workspaceId).toBe('ws-1')
    expect(value.mode).toBe('workspace')

    const linked = await post(
      route,
      envelope({ action: 'linkConversation', sessionId: 'transport-session', preparationId: value.preparationId }),
    )
    expect((linked.json.result as { ok: true; value: { link: { sessionId: string; workDirectory?: { root: string } } } }).value.link)
      .toMatchObject({ sessionId: 'transport-session', workDirectory: { root } })

    const found = await post(route, envelope({ action: 'getConversationLink', sessionId: 'transport-session' }))
    expect((found.json.result as { ok: true; value: { link: { sessionId: string } } }).value.link.sessionId).toBe('transport-session')
  })
})
