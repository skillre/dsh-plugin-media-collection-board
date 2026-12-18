import { mkdtemp, mkdir, rm, writeFile, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { LibraryStore } from '../src/store.js'
import { CollectionService, type CollectionRuntime, type MediaOps } from '../src/service.js'
import type { CommentSnapshot, TranscriptionProviderConfig } from '../src/types.js'
import type { SuggestionLlm, SuggestionGenerateOptions } from '../src/suggest.js'
import type { DouyinVideoInfo } from '../src/ingest/douyin.js'

export const SILICONFLOW: TranscriptionProviderConfig = {
  id: 'siliconflow',
  kind: 'siliconflow',
  label: '硅基流动 SenseVoice',
  enabled: true,
  baseUrl: 'https://api.siliconflow.cn/v1/audio/transcriptions',
  model: 'FunAudioLLM/SenseVoiceSmall',
  credentialRef: 'MEDIA_COLLECTION_BOARD_SILICONFLOW',
  timeoutMs: 5000,
}

export const BACKUP_PROVIDER: TranscriptionProviderConfig = {
  id: 'backup',
  kind: 'openai-compatible',
  label: '备用转写',
  enabled: true,
  baseUrl: 'https://backup.example.test/v1/audio/transcriptions',
  model: 'whisper-backup',
  credentialRef: 'MEDIA_COLLECTION_BOARD_BACKUP',
  timeoutMs: 5000,
}

export function fakeLlm(text: string, options: { fail?: boolean } = {}): SuggestionLlm {
  return {
    async *stream(requestOptions: SuggestionGenerateOptions): AsyncIterable<unknown> {
      if (options.fail) throw new Error('model unavailable (fake)')
      const system = typeof requestOptions.system === 'string' ? requestOptions.system : ''
      yield { type: 'text-delta', index: 0, text: system.includes('内容标签') ? '{"tags":[]}' : text }
      yield { type: 'finish', reason: { kind: 'stop' } }
    },
  }
}

export function makeFakeMedia(): MediaOps {
  return {
    checkFfmpeg: async () => ({ available: true, version: 'ffmpeg version test' }),
    downloadMedia: async (url: string, destPath: string) => {
      await mkdir(dirname(destPath), { recursive: true })
      await writeFile(destPath, 'fake-video-bytes')
      return { path: destPath, bytes: 16 }
    },
    extractAudio: async (_videoPath: string, audioPath: string) => {
      await mkdir(dirname(audioPath), { recursive: true })
      await writeFile(audioPath, 'fake-audio-bytes')
      return { path: audioPath }
    },
    splitAudio: async (audioPath: string) => [audioPath],
    prepareTencentAudio: async (_audioPath: string, outDir: string) => {
      await mkdir(outDir, { recursive: true })
      const out = join(outDir, 'tencent_000.mp3')
      await writeFile(out, 'fake-audio-bytes')
      return [out]
    },
    directoryStats: async (dir: string) => {
      let files = 0
      let bytes = 0
      const walk = async (current: string): Promise<void> => {
        let entries: { name: string; isDirectory(): boolean; isFile(): boolean }[]
        try {
          entries = await readdir(current, { withFileTypes: true })
        } catch {
          return
        }
        for (const entry of entries) {
          const target = join(current, entry.name)
          if (entry.isDirectory()) await walk(target)
          else if (entry.isFile()) files += 1
        }
      }
      await walk(dir)
      return { files, bytes }
    },
    ensureWritableDirectory: async (dir: string) => {
      try {
        await mkdir(dir, { recursive: true })
        const probe = join(dir, '.write-probe')
        await writeFile(probe, 'ok')
        await rm(probe, { force: true })
        return { ok: true }
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : String(error) }
      }
    },
    removePath: async (target: string) => {
      try {
        await rm(target, { recursive: true, force: true })
        return { ok: true }
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : String(error) }
      }
    },
    cleanDirectory: async (dir: string) => {
      let removed = 0
      try {
        const entries = await readdir(dir)
        for (const entry of entries) {
          await rm(join(dir, entry), { recursive: true, force: true })
          removed += 1
        }
        return { ok: true, removed }
      } catch (error) {
        return { ok: false, removed, error: error instanceof Error ? error.message : String(error) }
      }
    },
  }
}

export function defaultVideoInfo(overrides: Partial<DouyinVideoInfo> = {}): DouyinVideoInfo {
  return {
    videoId: '7000000000000000001',
    title: '测试视频：为什么内容能做成生意',
    authorName: '测试博主',
    coverUrl: 'https://example.test/cover.jpg',
    durationSeconds: 93,
    publishedAt: '2026-12-01T00:00:00.000Z',
    mediaUrl: 'https://example.test/media.mp4',
    ...overrides,
  }
}

export interface TestEnv {
  dataDir: string
  store: LibraryStore
  service: CollectionService
  runtime: CollectionRuntime
  now: () => string
  cleanup: () => Promise<void>
  tick: () => string
}

export interface TestEnvOptions {
  runtime?: Partial<CollectionRuntime>
  comments?: CommentSnapshot
  setup?: (runtime: CollectionRuntime) => void
  /** Write fixtures (for example a legacy library.json) before the store opens. */
  beforeOpen?: (dataDir: string) => void | Promise<void>
  durable?: boolean
}

export async function makeTestEnv(options: TestEnvOptions = {}): Promise<TestEnv> {
  const dataDir = await mkdtemp(join(tmpdir(), 'media-collection-board-test-'))
  await options.beforeOpen?.(dataDir)
  const store = await LibraryStore.open({ dataDir, durable: options.durable === true })
  let clock = Date.UTC(2026, 11, 14, 13, 0, 0)
  const now = (): string => new Date(clock++).toISOString()
  const tick = now
  const runtime: CollectionRuntime = {
    now,
    retryDelayMs: 0,
    log: () => undefined,
    getDefaultModel: () => ({ provider: 'dsh', model: 'dsh-default', label: 'DSH 默认测试模型' }),
    resolveVideo: async () => defaultVideoInfo(),
    transcribeAudio: async (req) => ({
      text: '第一段文字。\n\n第二段文字，来自语音。',
      providerId: req.provider.id,
      providerLabel: req.provider.label,
      model: req.provider.model,
    }),
    resolveCredential: async (ref) =>
      ref === SILICONFLOW.credentialRef || ref === BACKUP_PROVIDER.credentialRef ? 'test-key' : undefined,
    setCredential: async () => undefined,
    unsetCredential: async () => undefined,
    // Most tests exercise unrelated flows. Automatic categorization has its
    // own focused tests that inject a classifying answer; default to "no topic"
    // so it cannot create surprise categories here.
    llm: fakeLlm(JSON.stringify({ kind: 'none' })),
    media: makeFakeMedia(),
    ...(options.comments !== undefined
      ? { collectComments: async () => options.comments as CommentSnapshot }
      : {}),
    ...options.runtime,
  }
  if (runtime.media === undefined) runtime.media = makeFakeMedia()
  options.setup?.(runtime)
  const service = new CollectionService(store, runtime)
  await service.start()
  return {
    dataDir,
    store,
    service,
    runtime,
    now,
    tick,
    cleanup: async () => {
      service.close()
      await store.close()
      await rm(dataDir, { recursive: true, force: true })
    },
  }
}

export async function importOne(env: TestEnv, url = 'https://www.douyin.com/video/7000000000000000001', note?: string, extra?: { requestId?: string }): Promise<{
  entryId: string
  taskId: string
}> {
  const result = await env.service.confirmImport({
    picks: [{ url, kind: 'video', videoId: url.match(/video\/(\d+)/)?.[1] }],
    ...(note !== undefined ? { note } : {}),
    requestId: extra?.requestId ?? `req-${Math.random().toString(36).slice(2)}`,
  })
  return { entryId: result.createdIds[0] ?? result.existingIds[0] ?? '', taskId: result.taskIds[0] ?? '' }
}

export async function waitFor(env: TestEnv): Promise<void> {
  await env.service.idle()
  // A task step may queue a suggestion job from its tail; let both queues settle.
  await env.service.idle()
}
