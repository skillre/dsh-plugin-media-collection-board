import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context, Service } from '@deepseek-ai/cordis'
import { describe, expect, it } from 'vitest'
import * as plugin from '../src/index.js'
import type { FetchRoute } from '../src/transport.js'

async function callRoute(route: FetchRoute, payload: Record<string, unknown>): Promise<{
  ok: boolean
  value?: Record<string, unknown>
  error?: { code: string; message: string }
}> {
  const request = new Request('http://localhost/api/media-collection', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'client-request', rpcId: 'runtime-wiring', method: 'media-collection', payload }),
  })
  const response = await route.fetch(request)
  const body = (await response.json()) as { result: { ok: boolean; value?: Record<string, unknown>; error?: { code: string; message: string } } }
  return body.result
}

describe('host runtime wiring with delayed DSH services', () => {
  it('resolves credentials, models and tools when services become active after apply', async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'mcb-runtime-wiring-'))
    const routes: FetchRoute[] = []
    const registeredTools: string[] = []
    const removedTools: string[] = []
    const stored = new Map<string, string>()

    class DelayedCredentials extends Service {
      constructor(ctx: Context) {
        super(ctx, 'credentials')
      }
      async [Service.init](): Promise<void> {
        await new Promise((resolve) => setTimeout(resolve, 15))
      }
      async resolve(ref: string): Promise<{ value: string } | undefined> {
        const value = stored.get(ref)
        return value !== undefined ? { value } : undefined
      }
      async set(ref: string, value: string): Promise<void> {
        stored.set(ref, value)
      }
      async unset(ref: string): Promise<void> {
        stored.delete(ref)
      }
    }

    class DelayedTools extends Service {
      constructor(ctx: Context) {
        super(ctx, 'tools')
      }
      async [Service.init](): Promise<void> {
        await new Promise((resolve) => setTimeout(resolve, 15))
      }
      register(definition: { name: string }): () => void {
        registeredTools.push(definition.name)
        return () => {
          removedTools.push(definition.name)
        }
      }
    }

    const ctx = new Context()
    ctx.provide('connection', {
      fetch: {
        register(route: FetchRoute): () => Promise<void> {
          routes.push(route)
          return async () => undefined
        },
      },
    })

    const pluginFiber = ctx.plugin(plugin, { dataDir, enableTools: true, enableNetworkChecks: false })
    await pluginFiber
    expect(routes).toHaveLength(1)
    const route = routes[0]!

    // Before credentials-local finishes its async init, writes report the
    // existing explicit unsupported error instead of hanging or throwing.
    const beforeCredentials = await callRoute(route, {
      action: 'setCredential',
      ref: 'MEDIA_COLLECTION_BOARD_SILICONFLOW',
      value: 'isolated-test-key',
    })
    expect(beforeCredentials.ok).toBe(false)
    expect(beforeCredentials.error?.code).toBe('media-collection/unsupported')

    const credentialsFiber = ctx.plugin(DelayedCredentials)
    await credentialsFiber

    const saved = await callRoute(route, {
      action: 'setCredential',
      ref: 'MEDIA_COLLECTION_BOARD_SILICONFLOW',
      value: 'isolated-test-key',
    })
    expect(saved.ok).toBe(true)
    expect(stored.get('MEDIA_COLLECTION_BOARD_SILICONFLOW')).toBe('isolated-test-key')
    const health = (await callRoute(route, { action: 'refreshHealth', check: 'transcription' })).value?.health as {
      transcription: Array<{ id?: string; kind?: string; configured: boolean; credentialResolvable?: boolean }>
    }
    const silicon = health.transcription.find((item) => item.kind === 'siliconflow')
    expect(silicon?.configured).toBe(true)
    expect(silicon?.credentialResolvable).toBe(true)
    const tencent = health.transcription.find((item) => item.kind === 'tencent-asr')
    expect(tencent?.configured).toBe(false)

    const cleared = await callRoute(route, { action: 'clearCredential', ref: 'MEDIA_COLLECTION_BOARD_SILICONFLOW' })
    expect(cleared.ok).toBe(true)
    expect(stored.has('MEDIA_COLLECTION_BOARD_SILICONFLOW')).toBe(false)

    // Model accessors pick up services mounted after this plugin applied.
    const beforeModels = (await callRoute(route, { action: 'refreshHealth', check: 'all' })).value?.health as {
      model: { status: string }
    }
    expect(beforeModels.model.status).toBe('none')
    ctx.provide('agentDefaultModel', {
      currentSelection: () => ({ provider: 'demo-provider', model: 'demo-model' }),
    })
    ctx.provide('llm', {
      stream: async function* () {
        yield { type: 'text', text: 'ok' }
      },
    })
    ctx.provide('modelController', {
      catalog: async () => ({
        default: { provider: 'demo-provider', model: 'demo-model' },
        routableProviders: ['demo-provider'],
        groups: [{ id: 'demo-provider', name: 'Demo Provider', models: [{ id: 'demo-model', name: 'Demo Model' }] }],
        failures: [],
      }),
    })
    const afterModels = (await callRoute(route, { action: 'refreshHealth', check: 'all' })).value?.health as {
      model: { status: string; label?: string }
    }
    expect(afterModels.model.status).toBe('ready')
    expect(afterModels.model.label).toBe('demo-model · demo-provider')
    const settings = (await callRoute(route, { action: 'updateSettings', patch: {} })).value as {
      models: { options: Array<{ provider: string; model: string }> }
    }
    expect(settings.models.options).toEqual([expect.objectContaining({ provider: 'demo-provider', model: 'demo-model' })])

    // Tools register once the tools service finishes its own async init.
    const toolsFiber = ctx.plugin(DelayedTools)
    await toolsFiber
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(registeredTools.sort()).toEqual([
      'collection_import_selected',
      'collection_organize',
      'collection_preview_import',
      'collection_read_entry',
      'collection_refresh',
      'collection_search',
      'collection_tree',
    ])

    await pluginFiber.dispose()
    await toolsFiber.dispose()
    await credentialsFiber.dispose()
    await ctx.fiber.dispose()
    expect(removedTools.sort()).toEqual([
      'collection_import_selected',
      'collection_organize',
      'collection_preview_import',
      'collection_read_entry',
      'collection_refresh',
      'collection_search',
      'collection_tree',
    ])
    await rm(dataDir, { recursive: true, force: true })
  })
})
