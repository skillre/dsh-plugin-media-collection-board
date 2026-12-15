/**
 * Durable library store: one JSON document per DSH user profile.
 *
 * Writes are serialized, applied to a structured clone and persisted with an
 * atomic temp-file + rename before the in-memory snapshot is replaced. A
 * failed write therefore leaves both the file and the in-memory state intact.
 * A corrupt file is preserved beside the original, never silently discarded.
 */

import { copyFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { copyFileSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { LIBRARY_SCHEMA_VERSION } from './types.js'
import type {
  CommentSnapshot,
  ConversationLink,
  Creator,
  Entry,
  MaintenanceState,
  Settings,
  TaskRecord,
  Theme,
  ThemeSuggestion,
  TranscriptView,
} from './types.js'

export interface LibraryData {
  schemaVersion: number
  revision: number
  createdAt: string
  updatedAt: string
  entries: Entry[]
  creators: Creator[]
  themes: Theme[]
  tasks: TaskRecord[]
  conversations: ConversationLink[]
  settings: Settings
  maintenance: MaintenanceState
  /** Last explicitly recorded idempotent import request keys. */
  completedImports: {
    requestId: string
    createdIds: string[]
    existingIds: string[]
    taskIds: string[]
    at: string
  }[]
  /** Short notes about recovered corruption etc., surfaced in health. */
  warnings: string[]
}

export interface StoreOptions {
  dataDir: string
  now?: () => string
}

export function defaultSettings(): Settings {
  return {
    autoSuggest: true,
    autoPresentation: true,
    suggestionModel: { mode: 'follow-default' },
    transcription: {
      providers: [
        {
          id: 'siliconflow',
          kind: 'siliconflow',
          label: '硅基流动 SenseVoice',
          enabled: true,
          baseUrl: 'https://api.siliconflow.cn/v1/audio/transcriptions',
          model: 'FunAudioLLM/SenseVoiceSmall',
          credentialRef: 'media-collection-board:siliconflow',
          timeoutMs: 120000,
        },
      ],
    },
    collection: {},
    tempMedia: { autoCleanup: true },
  }
}

export function emptyLibrary(now: string = new Date().toISOString()): LibraryData {
  return {
    schemaVersion: LIBRARY_SCHEMA_VERSION,
    revision: 0,
    createdAt: now,
    updatedAt: now,
    entries: [],
    creators: [],
    themes: [],
    tasks: [],
    conversations: [],
    settings: defaultSettings(),
    maintenance: { leftoverCount: 0 },
    completedImports: [],
    warnings: [],
  }
}

export class StoreError extends Error {
  readonly code = 'media-collection/store'
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'StoreError'
  }
}

export class LibraryStore {
  readonly dataDir: string
  readonly libraryPath: string
  readonly tmpDir: string
  private data: LibraryData
  private readonly now: () => string
  private readonly listeners = new Set<() => void>()
  private chain: Promise<unknown> = Promise.resolve()

  private constructor(options: StoreOptions, data: LibraryData) {
    this.dataDir = options.dataDir
    this.libraryPath = join(options.dataDir, 'library.json')
    this.tmpDir = join(options.dataDir, 'tmp')
    this.now = options.now ?? (() => new Date().toISOString())
    this.data = data
  }

  static async open(options: StoreOptions): Promise<LibraryStore> {
    await mkdir(options.dataDir, { recursive: true })
    await mkdir(join(options.dataDir, 'tmp'), { recursive: true })
    let data: LibraryData | undefined
    let warnings: string[] = []
    try {
      const raw = await readFile(join(options.dataDir, 'library.json'), 'utf8')
      const parsed: unknown = JSON.parse(raw)
      data = normalizeLoaded(parsed, options.now?.() ?? new Date().toISOString())
    } catch (error) {
      const code = (error as NodeJS.ErrnoException | undefined)?.code
      if (code === 'ENOENT') {
        data = emptyLibrary(options.now?.())
      } else {
        // Preserve the unreadable file before starting a fresh library.
        const stamp = new Date().toISOString().replace(/[:.]/g, '-')
        const backup = join(options.dataDir, `library.json.corrupt-${stamp}`)
        try {
          await copyFile(join(options.dataDir, 'library.json'), backup)
          warnings = [`原有 library.json 无法读取，已备份为 ${backup}，当前启动使用空库。`]
        } catch {
          warnings = ['原有 library.json 无法读取，且备份失败；当前启动使用空库。']
        }
        data = emptyLibrary(options.now?.())
        data.warnings = warnings
        await writeJsonAtomic(join(options.dataDir, 'library.json'), data)
      }
    }
    const store = new LibraryStore(options, data)
    return store
  }

  /**
   * Synchronous sibling of `open` for the Cordis activation path: the plugin
   * apply function stays synchronous, so the route and tools exist from the
   * first tick. The library is a small personal JSON document; reading it once
   * synchronously at activation is cheap.
   */
  static openSync(options: StoreOptions): LibraryStore {
    mkdirSync(options.dataDir, { recursive: true })
    const tmpDir = join(options.dataDir, 'tmp')
    mkdirSync(tmpDir, { recursive: true })
    const libraryPath = join(options.dataDir, 'library.json')
    const now = options.now?.() ?? new Date().toISOString()
    let data: LibraryData
    try {
      const raw = readFileSync(libraryPath, 'utf8')
      data = normalizeLoaded(JSON.parse(raw) as unknown, now)
    } catch (error) {
      const code = (error as NodeJS.ErrnoException | undefined)?.code
      if (code === 'ENOENT') {
        data = emptyLibrary(now)
        try {
          writeFileSync(libraryPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
        } catch {
          /* a read-only first run surfaces on the first mutation */
        }
      } else {
        const stamp = new Date().toISOString().replace(/[:.]/g, '-')
        const backup = join(options.dataDir, `library.json.corrupt-${stamp}`)
        let warning = '原有 library.json 无法读取，当前启动使用空库。'
        try {
          copyFileSync(libraryPath, backup)
          warning = `原有 library.json 无法读取，已备份为 ${backup}，当前启动使用空库。`
        } catch {
          warning = '原有 library.json 无法读取，且备份失败；当前启动使用空库。'
        }
        data = emptyLibrary(now)
        data.warnings = [warning]
        try {
          const tmp = `${libraryPath}.${randomUUID()}.tmp`
          writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
          renameSync(tmp, libraryPath)
        } catch {
          try {
            rmSync(`${libraryPath}.tmp`, { force: true })
          } catch {
            /* ignore */
          }
        }
      }
    }
    return new LibraryStore(options, data)
  }

  /** Read-only view of the current snapshot. Callers must not mutate it. */
  snapshot(): LibraryData {
    return this.data
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private emit(): void {
    for (const listener of this.listeners) {
      try {
        listener()
      } catch {
        // Observers must never break a committed write.
      }
    }
  }

  /**
   * Apply one atomic change. The callback runs against a clone; its return
   * value is handed to the caller after the new document is durably replaced.
   */
  mutate<T>(mutator: (draft: LibraryData) => T | Promise<T>): Promise<T> {
    const run = this.chain.then(
      () => this.applyMutation(mutator),
      () => this.applyMutation(mutator),
    )
    this.chain = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  private async applyMutation<T>(mutator: (draft: LibraryData) => T | Promise<T>): Promise<T> {
    const draft = structuredClone(this.data)
    const result = await mutator(draft)
    draft.revision = this.data.revision + 1
    draft.updatedAt = this.now()
    draft.schemaVersion = LIBRARY_SCHEMA_VERSION
    await writeJsonAtomic(this.libraryPath, draft)
    this.data = draft
    this.emit()
    return result
  }

  /** Wait until queued mutations have settled (used by tests and shutdown). */
  async flush(): Promise<void> {
    await this.chain
  }

  async close(): Promise<void> {
    await this.flush()
  }

  /** Remove temporary files left by earlier runs; used at boot and by the UI. */
  async cleanTmp(): Promise<{ ok: boolean; removed: number; error?: string }> {
    let removed = 0
    let error: string | undefined
    try {
      const { readdir, rm: remove } = await import('node:fs/promises')
      let names: string[] = []
      try {
        names = await readdir(this.tmpDir)
      } catch {
        await mkdir(this.tmpDir, { recursive: true })
        names = []
      }
      for (const name of names) {
        try {
          await remove(join(this.tmpDir, name), { recursive: true, force: true })
          removed += 1
        } catch (cause) {
          error = cause instanceof Error ? cause.message : String(cause)
        }
      }
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause)
    }
    await this.mutate((draft) => {
      draft.maintenance.lastCleanupAt = this.now()
      draft.maintenance.leftoverCount = 0
      if (error !== undefined) draft.maintenance.lastCleanupError = error
      else delete draft.maintenance.lastCleanupError
    })
    return error === undefined ? { ok: true, removed } : { ok: false, removed, error }
  }

  /** Delete a temp artifact; never throws. */
  async removeTemp(target: string): Promise<boolean> {
    try {
      await rm(target, { recursive: true, force: true })
      return true
    } catch {
      return false
    }
  }
}

async function writeJsonAtomic(path: string, value: unknown): Promise<void> {
  const tmp = `${path}.${randomUUID()}.tmp`
  try {
    await writeFile(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
    await rename(tmp, path)
  } catch (error) {
    await rm(tmp, { force: true }).catch(() => undefined)
    throw new StoreError(`写入资料库失败：${error instanceof Error ? error.message : String(error)}`, { cause: error })
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : []
}

/**
 * Bring any readable older document to the current shape. Missing collections
 * default to empty; a missing settings block falls back to the built-in
 * defaults. Unknown fields survive (structuredClone keeps them) so a newer
 * version's data is not destroyed merely by opening it in this version.
 */
export function normalizeLoaded(parsed: unknown, now: string = new Date().toISOString()): LibraryData {
  if (!isRecord(parsed) || typeof parsed.schemaVersion !== 'number') {
    throw new StoreError('library.json 不是可识别的资料库文档')
  }
  if (parsed.schemaVersion > LIBRARY_SCHEMA_VERSION) {
    throw new StoreError(
      `library.json 的版本 ${String(parsed.schemaVersion)} 比当前插件支持的 ${LIBRARY_SCHEMA_VERSION} 更新，已拒绝加载以免破坏数据。`,
    )
  }
  const base = emptyLibrary(typeof parsed.createdAt === 'string' ? parsed.createdAt : now)
  const settings = isRecord(parsed.settings) ? parsed.settings : {}
  const transcription = isRecord(settings.transcription) ? settings.transcription : {}
  const suggestionModel = isRecord(settings.suggestionModel) ? settings.suggestionModel : {}
  const collection = isRecord(settings.collection) ? settings.collection : {}
  return {
    ...(parsed as unknown as LibraryData),
    schemaVersion: LIBRARY_SCHEMA_VERSION,
    revision: typeof parsed.revision === 'number' ? parsed.revision : 0,
    createdAt: base.createdAt,
    updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : now,
    entries: asArray<Entry>(parsed.entries),
    creators: asArray<Creator>(parsed.creators),
    themes: asArray<Theme>(parsed.themes),
    tasks: asArray<TaskRecord>(parsed.tasks),
    conversations: asArray<ConversationLink>(parsed.conversations),
    completedImports: asArray(parsed.completedImports),
    warnings: asArray<string>(parsed.warnings),
    maintenance: isRecord(parsed.maintenance)
      ? ({ leftoverCount: 0, ...(parsed.maintenance as object) } as MaintenanceState)
      : { leftoverCount: 0 },
    settings: {
      autoSuggest: typeof settings.autoSuggest === 'boolean' ? settings.autoSuggest : base.settings.autoSuggest,
      autoPresentation:
        typeof settings.autoPresentation === 'boolean' ? settings.autoPresentation : base.settings.autoPresentation,
      suggestionModel:
        suggestionModel.mode === 'custom' || suggestionModel.mode === 'follow-default'
          ? (suggestionModel as unknown as Settings['suggestionModel'])
          : base.settings.suggestionModel,
      transcription: {
        providers: Array.isArray(transcription.providers)
          ? (transcription.providers as Settings['transcription']['providers'])
          : base.settings.transcription.providers,
      },
      collection: collection as Settings['collection'],
      tempMedia: { autoCleanup: true },
    },
  }
}

/** Convenience: parse an entry's canonical comment snapshot list safely. */
export function latestCommentSnapshot(entry: Pick<Entry, 'commentSnapshots'>): CommentSnapshot | undefined {
  return entry.commentSnapshots[entry.commentSnapshots.length - 1]
}

export function latestTranscript(entry: Pick<Entry, 'transcript'>): TranscriptView | undefined {
  return entry.transcript
}

export function findTheme(data: LibraryData, themeId: string): Theme | undefined {
  return data.themes.find((theme) => theme.id === themeId)
}

export function findSuggestion(entry: Entry): ThemeSuggestion | undefined {
  return entry.suggestion
}
