/**
 * Host entry of the Media Collection Board.
 *
 * Owns one per-profile local library, the exact Connection route the Client
 * renders from, the durable task runner, and the DSH tools. Registrations are
 * made on this plugin's own Cordis context, so unloading the row releases the
 * route, tools, approval listener and in-flight task controllers together.
 */

import type { Context } from '@deepseek-ai/cordis'
import { homedir } from 'node:os'
import { Config, resolveConfig, resolveDataDir } from './config.js'
import { LibraryStore } from './store.js'
import { CollectionService, type CollectionRuntime, type ResolvedModelRef } from './service.js'
import { createCollectionRoute, type HostConnection } from './transport.js'
import { createCollectionApprovalHandler, createCollectionToolDefinitions, type CollectionToolDefinition } from './tools.js'
import { DOUYIN_MOBILE_USER_AGENT, resolveDouyinVideo } from './ingest/douyin.js'
import type { ConversationWorkspaceRegistry } from './workdirs.js'

export { Config, resolveConfig, resolveDataDir }
export const name = 'skillre-media-collection-board'
/** `connection` is a hard dependency: without it the board has no transport. */
export const inject = ['connection']

// ---------------------------------------------------------------------------
// Minimal structural faces of optional Host services (queried with
// cordis_inspect on 2026-12-14). Services are read with ctx.get() so a profile
// without a tool registry, credential service or LLM still mounts the library.
// ---------------------------------------------------------------------------

interface CredentialsFace {
  resolve(ref: unknown): Promise<{ value: string; source?: string } | undefined>
  set(ref: unknown, value: string): Promise<void>
  unset(ref: unknown): Promise<void>
}

interface LlmFace {
  stream(options: unknown): AsyncIterable<unknown>
}

interface DefaultModelFace {
  currentSelection(): { provider: string; model: string; reasoningEffort?: string } | undefined
}

interface ModelControllerFace {
  catalog(): Promise<{
    default: { provider: string; model: string; reasoningEffort?: string }
    routableProviders: readonly string[]
    groups: readonly {
      id: string
      name: string
      models: readonly { id: string; name: string; description?: string }[]
    }[]
    failures: readonly { id: string; name: string; message: string }[]
  }>
}

interface ToolsFace {
  register(definition: unknown): () => void
}

interface EventFace {
  on(event: string, listener: (...args: never[]) => unknown): () => void
}

interface LoggerFace {
  info?(message: string): void
  warn?(message: string): void
  error?(message: string): void
}

function getService<T>(ctx: Context, key: string): T | undefined {
  try {
    return ctx.get(key) as T | undefined
  } catch {
    return undefined
  }
}

function modelLabel(selection: { provider: string; model: string }): string {
  return `${selection.model} · ${selection.provider}`
}

export function apply(ctx: Context, rawConfig: unknown = {}): void {
  const config = resolveConfig(rawConfig)
  const dataDir = resolveDataDir(config.dataDir, process.env, homedir(), process.argv.slice(2))
  const connection = getService<HostConnection>(ctx, 'connection')
  if (connection?.fetch?.register === undefined) {
    throw new Error('media-collection-board needs the current DSH Connection exact Fetch-route registry.')
  }

  const logger = (ctx as unknown as { logger?: LoggerFace }).logger
  const log = (level: 'info' | 'warn' | 'error', message: string): void => {
    const line = `media-collection-board: ${message}`
    const sink = logger?.[level]
    if (typeof sink === 'function') sink.call(logger, line)
    else if (level !== 'info') console.warn(line)
  }

  // Opening the library is the one fatal step: without it there is nothing to
  // serve. It is synchronous so the route and tools exist from the first tick.
  const store = LibraryStore.openSync({ dataDir })

  // DSH services with async init (notably credentials-local) may still be
  // PENDING when this plugin applies. Optional services are therefore resolved
  // through accessors on every operation instead of being captured once here.
  const runtime: CollectionRuntime = {
    log,
    get getDefaultModel() {
      const defaultModel = getService<DefaultModelFace>(ctx, 'agentDefaultModel')
      if (defaultModel?.currentSelection === undefined) return undefined
      return (): ResolvedModelRef | undefined => {
        const selection = defaultModel.currentSelection()
        if (selection === undefined || typeof selection.provider !== 'string' || typeof selection.model !== 'string') return undefined
        return {
          provider: selection.provider,
          model: selection.model,
          ...(typeof selection.reasoningEffort === 'string' ? { reasoningEffort: selection.reasoningEffort } : {}),
          label: modelLabel(selection),
        }
      }
    },
    get getModelCatalog() {
      const modelController = getService<ModelControllerFace>(ctx, 'modelController')
      if (modelController?.catalog === undefined) return undefined
      return async () => {
        const catalog = await modelController.catalog()
        const options = catalog.groups.flatMap((group) =>
          group.models.map((model) => ({
            provider: group.id,
            model: model.id,
            label: model.name !== '' ? model.name : model.id,
            providerLabel: group.name !== '' ? group.name : group.id,
          })),
        )
        const defaultOption = options.find(
          (option) => option.provider === catalog.default.provider && option.model === catalog.default.model,
        )
        return {
          options,
          ...(catalog.default.provider !== ''
            ? { defaultLabel: defaultOption?.label ?? `${catalog.default.provider}/${catalog.default.model}` }
            : {}),
          failures: catalog.failures.map((failure) => ({ label: failure.name, message: failure.message })),
        }
      }
    },
    get resolveCredential() {
      const credentials = getService<CredentialsFace>(ctx, 'credentials')
      if (credentials?.resolve === undefined) return undefined
      return async (ref: string): Promise<string | undefined> => {
        const resolved = await credentials.resolve(ref)
        return resolved?.value
      }
    },
    get setCredential() {
      const credentials = getService<CredentialsFace>(ctx, 'credentials')
      if (credentials?.resolve === undefined || credentials.set === undefined) return undefined
      return async (ref: string, value: string): Promise<void> => {
        await credentials.set(ref, value)
      }
    },
    get unsetCredential() {
      const credentials = getService<CredentialsFace>(ctx, 'credentials')
      if (credentials?.resolve === undefined || credentials.unset === undefined) return undefined
      return async (ref: string): Promise<void> => {
        await credentials.unset(ref)
      }
    },
    get getWorkspaceRegistry() {
      return () => getService<ConversationWorkspaceRegistry>(ctx, 'workspaceRegistry')
    },
    get llm(): CollectionRuntime['llm'] {
      const service = getService<LlmFace>(ctx, 'llm')
      if (service?.stream === undefined) return undefined
      return { stream: (options) => service.stream(options) }
    },
    resolveVideo: (url, signal) => resolveDouyinVideo(url, signal !== undefined ? { signal } : {}),
    ...(config.enableNetworkChecks
      ? {
          probeDouyin: async () => {
            try {
              const response = await fetch('https://www.douyin.com/', {
                method: 'GET',
                headers: { 'User-Agent': DOUYIN_MOBILE_USER_AGENT, Accept: 'text/html,application/xhtml+xml' },
                redirect: 'follow',
                signal: AbortSignal.timeout(6000),
              })
              try {
                await response.body?.cancel()
              } catch {
                /* ignore body cancellation */
              }
              if (response.status >= 500) {
                return { ok: false, message: `抖音当前返回服务端错误（HTTP ${response.status}）；链接仍可保存，稍后再试。` }
              }
              return {
                ok: true,
                message: `网络可达（HTTP ${response.status}）。内置采集来自分享页解析、不是官方接口，平台改版时仍可能失效。`,
              }
            } catch (error) {
              return {
                ok: false,
                message: `没有连上抖音分享页：${error instanceof Error ? error.message : String(error)}。可以先保存链接，稍后重试或配置备用采集服务。`,
              }
            }
          },
        }
      : {}),
  }

  const service = new CollectionService(store, runtime)

  // Startup recovery (leftover temp cleanup + interrupted tasks requeued) runs
  // without blocking activation; its own failures are logged, never thrown.
  void service.start().catch((error: unknown) => {
    log('warn', `startup recovery failed: ${error instanceof Error ? error.message : String(error)}`)
  })

  ctx.effect(() => () => {
    service.close()
    return store.close().catch(() => undefined)
  }, 'media-collection-board lifetime')

  ctx.effect(
    () => connection.fetch.register(createCollectionRoute(service)),
    'media-collection-board client route',
  )

  if (config.enableTools) {
    const definitions: CollectionToolDefinition[] = createCollectionToolDefinitions(service)
    const registerTools = (targetCtx: Context): void => {
      const tools = getService<ToolsFace>(targetCtx, 'tools')
      if (tools?.register === undefined) return
      for (const definition of definitions) {
        targetCtx.effect(() => tools.register(definition), `media-collection-board tool ${definition.name}`)
      }
    }
    if (typeof ctx.inject === 'function') {
      ctx.inject(['tools'], (toolsCtx) => {
        registerTools(toolsCtx)
      })
    } else {
      registerTools(ctx)
    }
    const events = ctx as unknown as EventFace
    if (typeof events.on === 'function') {
      try {
        ctx.effect(
          () => events.on('tools/pre-execute', createCollectionApprovalHandler(service) as never),
          'media-collection-board write approval',
        )
      } catch (error) {
        log('warn', `tools approval listener was not installed: ${error instanceof Error ? error.message : String(error)}`)
      }
    }
  }
}
