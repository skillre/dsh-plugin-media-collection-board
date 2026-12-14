import { describe, expect, it } from 'vitest'
import * as plugin from '../src/index.js'
import { Config, resolveConfig, resolveDataDir } from '../src/index.js'

describe('@skillre/dsh-plugin-media-collection-board host contract', () => {
  it('exports the Cordis function-plugin contract and hard dependency on connection', () => {
    expect(plugin.name).toBe('skillre-media-collection-board')
    expect(plugin.apply).toBeTypeOf('function')
    expect(plugin.inject).toEqual(['connection'])
    expect('default' in plugin).toBe(false)
  })

  it('resolves config defaults and rejects relative dataDir', () => {
    expect(resolveConfig({})).toEqual({ dataDir: '', enableTools: true, enableNetworkChecks: true })
    expect(Config).toBeTruthy()
    expect(resolveDataDir('~/library', {}, '/home/u')).toBe('/home/u/library')
    expect(resolveDataDir('', { DSH_PROFILE_DIR: '/p/desktop' }, '/home/u')).toBe('/p/desktop/media-collection-board')
    expect(resolveDataDir('', { DSH_HOME: '/h/.dsh' }, '/home/u')).toBe('/h/.dsh/media-collection-board')
    expect(resolveDataDir('', {}, '/home/u')).toBe('/home/u/.dsh/media-collection-board')
    expect(() => resolveDataDir('relative/path', {}, '/home/u')).toThrow(/absolute/)
    // Booting another profile from a shell that still carries the desktop env must follow --profile.
    expect(
      resolveDataDir('', { DSH_HOME: '/h/.dsh', DSH_PROFILE_DIR: '/h/.dsh/profiles/desktop' }, '/home/u', ['--profile', 'mount-web', '--no-open']),
    ).toBe('/h/.dsh/profiles/mount-web/media-collection-board')
  })
})

describe('host activation wiring', () => {
  it('registers the route, the seven tools, and the write-approval listener on the plugin context', async () => {
    const { mkdtemp, rm } = await import('node:fs/promises')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')
    const { createCollectionRoute } = await import('../src/transport.js')
    const dir = await mkdtemp(join(tmpdir(), 'mcb-activation-'))
    const routes: { path: string }[] = []
    const registeredTools: string[] = []
    const listeners: { event: string; listener: (...args: never[]) => unknown }[] = []
    const disposers: (() => unknown)[] = []
    const fakeCtx = {
      get(key: string) {
        if (key === 'connection') {
          return {
            fetch: {
              register(route: unknown) {
                routes.push(route as { path: string })
                return async () => undefined
              },
            },
          }
        }
        if (key === 'tools') {
          return {
            register(definition: { name: string }) {
              registeredTools.push(definition.name)
              return () => undefined
            },
          }
        }
        return undefined
      },
      effect(callback: () => unknown) {
        const disposer = callback()
        if (typeof disposer === 'function') disposers.push(disposer as () => unknown)
        return () => undefined
      },
      on(event: string, listener: (...args: never[]) => unknown) {
        listeners.push({ event, listener })
        return () => undefined
      },
      logger: { info() {}, warn() {}, error() {} },
    }
    plugin.apply(fakeCtx as never, { dataDir: dir, enableNetworkChecks: false })
    expect(routes).toHaveLength(1)
    expect(routes[0]!.path).toBe('/api/media-collection')
    expect(routes[0]).toBeInstanceOf(Object)
    expect(registeredTools).toEqual([
      'collection_tree',
      'collection_search',
      'collection_read_entry',
      'collection_preview_import',
      'collection_import_selected',
      'collection_organize',
      'collection_refresh',
    ])
    expect(listeners).toHaveLength(1)
    expect(listeners[0]!.event).toBe('tools/pre-execute')
    // Read tools pass through the approval waterfall untouched.
    const next = async (): Promise<{ kind: 'allow' }> => ({ kind: 'allow' })
    expect(await listeners[0]!.listener({ name: 'collection_search', arguments: {} } as never, next as never)).toEqual({ kind: 'allow' })
    // Write tools ask the Host to confirm.
    const asked = (await listeners[0]!.listener(
      { name: 'collection_refresh', arguments: { id: 'ent_x' } } as never,
      next as never,
    )) as { kind: string; reason: string }
    expect(asked.kind).toBe('ask')
    expect(asked.reason).toContain('刷新')
    for (const disposer of disposers) {
      try {
        await disposer()
      } catch {
        /* route disposer may be async; ignore */
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 30))
    await rm(dir, { recursive: true, force: true })
    expect(typeof createCollectionRoute).toBe('function')
  })
})
