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
import { createHash, randomUUID } from 'node:crypto'
import { join } from 'node:path'
import {
  LIBRARY_SCHEMA_VERSION,
  credentialRefForId,
  isValidCredentialRef,
  migrateLegacyCredentialRef,
} from './types.js'
import type {
  CommentSnapshot,
  ConversationLink,
  Creator,
  Entry,
  MaintenanceState,
  MigrationReport,
  Settings,
  TaskRecord,
  Category,
  CategorySuggestion,
  Tag,
  TranscriptView,
} from './types.js'
import { migrateV1ToV2 } from './migrate.js'

export interface LibraryData {
  schemaVersion: number
  revision: number
  createdAt: string
  updatedAt: string
  entries: Entry[]
  creators: Creator[]
  categories: Category[]
  tags: Tag[]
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
  migrationReport?: MigrationReport
}

export interface StoreOptions {
  dataDir: string
  now?: () => string
}

/** A legacy credential reference rewritten while loading `library.json`. */
export interface CredentialRefMigration {
  from: string
  to: string
}

export function defaultSettings(): Settings {
  return {
    autoSuggest: true,
    autoTag: true,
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
          credentialRef: credentialRefForId('siliconflow'),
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
    categories: [],
    tags: [],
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
  /** Legacy refs rewritten at load; DSH credential entries still need moving. */
  readonly credentialRefMigrations: readonly CredentialRefMigration[]
  private data: LibraryData
  private readonly now: () => string
  private readonly listeners = new Set<() => void>()
  private chain: Promise<unknown> = Promise.resolve()

  private constructor(
    options: StoreOptions,
    data: LibraryData,
    credentialRefMigrations: CredentialRefMigration[] = [],
  ) {
    this.dataDir = options.dataDir
    this.libraryPath = join(options.dataDir, 'library.json')
    this.tmpDir = join(options.dataDir, 'tmp')
    this.now = options.now ?? (() => new Date().toISOString())
    this.data = data
    this.credentialRefMigrations = credentialRefMigrations
  }

  static async open(options: StoreOptions): Promise<LibraryStore> {
    await mkdir(options.dataDir, { recursive: true })
    await mkdir(join(options.dataDir, 'tmp'), { recursive: true })
    let data: LibraryData | undefined
    let warnings: string[] = []
    let loadedVersion = 0
    const now = options.now?.() ?? new Date().toISOString()
    try {
      const raw = await readFile(join(options.dataDir, 'library.json'), 'utf8')
      const parsed: unknown = JSON.parse(raw)
      if (isRecord(parsed) && typeof parsed.schemaVersion === 'number') loadedVersion = parsed.schemaVersion
      data = normalizeLoaded(parsed, now)
    } catch (error) {
      const code = (error as NodeJS.ErrnoException | undefined)?.code
      if (code === 'ENOENT') {
        data = emptyLibrary(now)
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
        data = emptyLibrary(now)
        data.warnings = warnings
        await writeJsonAtomic(join(options.dataDir, 'library.json'), data)
      }
    }
    if (loadedVersion === 1 && data.migrationReport !== undefined) {
      const backupDir = join(options.dataDir, 'backups')
      const stamp = `${now.replace(/[:.]/g, '-')}-${randomUUID().slice(0, 6)}`
      const backupPath = join(backupDir, `library.pre-v2-${stamp}.json`)
      try {
        await mkdir(backupDir, { recursive: true })
        await copyFile(join(options.dataDir, 'library.json'), backupPath)
        data.migrationReport.backupPath = backupPath
        data.revision += 1
        data.updatedAt = now
        await writeJsonAtomic(join(options.dataDir, 'library.json'), data)
      } catch (error) {
        throw new StoreError(
          `资料库升级前备份失败，已保留原文件并停止写入：${error instanceof Error ? error.message : String(error)}`,
          { cause: error },
        )
      }
    }
    const credentialRefMigrations = migrateStoredCredentialRefs(data)
    if (credentialRefMigrations.length > 0) {
      data.revision += 1
      data.updatedAt = now
      try {
        await writeJsonAtomic(join(options.dataDir, 'library.json'), data)
      } catch (error) {
        data.warnings.push(
          `凭据引用迁移已应用，但写回 library.json 失败：${error instanceof Error ? error.message : String(error)}`,
        )
      }
    }
    return new LibraryStore(options, data, credentialRefMigrations)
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
    let loadedVersion = 0
    try {
      const raw = readFileSync(libraryPath, 'utf8')
      const parsed: unknown = JSON.parse(raw)
      if (isRecord(parsed) && typeof parsed.schemaVersion === 'number') loadedVersion = parsed.schemaVersion
      data = normalizeLoaded(parsed, now)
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
    if (loadedVersion === 1 && data.migrationReport !== undefined) {
      const backupDir = join(options.dataDir, 'backups')
      const stamp = `${now.replace(/[:.]/g, '-')}-${randomUUID().slice(0, 6)}`
      const backupPath = join(backupDir, `library.pre-v2-${stamp}.json`)
      try {
        mkdirSync(backupDir, { recursive: true })
        copyFileSync(libraryPath, backupPath)
        data.migrationReport.backupPath = backupPath
        data.revision += 1
        data.updatedAt = now
        writeJsonSyncAtomic(libraryPath, data)
      } catch (error) {
        throw new StoreError(
          `资料库升级前备份失败，已保留原文件并停止写入：${error instanceof Error ? error.message : String(error)}`,
          { cause: error },
        )
      }
    }
    const credentialRefMigrations = migrateStoredCredentialRefs(data)
    if (credentialRefMigrations.length > 0) {
      data.revision += 1
      data.updatedAt = now
      try {
        writeJsonSyncAtomic(libraryPath, data)
      } catch (error) {
        data.warnings.push(
          `凭据引用迁移已应用，但写回 library.json 失败：${error instanceof Error ? error.message : String(error)}`,
        )
      }
    }
    return new LibraryStore(options, data, credentialRefMigrations)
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

function writeJsonSyncAtomic(path: string, value: unknown): void {
  const tmp = `${path}.${randomUUID()}.tmp`
  try {
    writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
    renameSync(tmp, path)
  } catch (error) {
    try {
      rmSync(tmp, { force: true })
    } catch {
      /* ignore cleanup failure */
    }
    throw error
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : []
}

/**
 * Rewrite stored credential references that the old plugin built from its
 * `media-collection-board:` pseudo-namespace. DSH CredentialRefs are flat
 * environment-variable-shaped names, so `:` and `-` are never valid there.
 *
 * The mapping is deterministic (invalid tails are uppercased with `_`), keeps
 * already-valid references intact, and disambiguates collisions with a short
 * hash. `LibraryStore` hands the returned pairs to the credential service so
 * any secret still stored under a legacy ref can be moved to its successor.
 */
export function migrateStoredCredentialRefs(data: LibraryData): CredentialRefMigration[] {
  const slots: { credentialRef: string }[] = []
  const used = new Set<string>()
  const collect = (value: unknown): void => {
    if (value === null || typeof value !== 'object') return
    const ref = (value as { credentialRef?: unknown }).credentialRef
    if (typeof ref !== 'string') return
    if (isValidCredentialRef(ref)) used.add(ref)
    else slots.push(value as { credentialRef: string })
  }

  for (const provider of data.settings.transcription.providers) collect(provider)
  collect(data.settings.collection.external)
  if (slots.length === 0) return []

  const mapping = new Map<string, string>()
  const migrations: CredentialRefMigration[] = []
  for (const slot of slots) {
    const from = slot.credentialRef
    let to = mapping.get(from)
    if (to === undefined) {
      const base = migrateLegacyCredentialRef(from) ?? credentialRefForId(from)
      to = base
      if (used.has(to)) {
        const digest = createHash('sha1').update(from).digest('hex').slice(0, 8).toUpperCase()
        to = `${base}_${digest}`
        let sequence = 2
        while (used.has(to)) to = `${base}_${digest}_${sequence++}`
      }
      used.add(to)
      mapping.set(from, to)
      migrations.push({ from, to })
    }
    slot.credentialRef = to
  }
  return migrations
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
  const migrated = parsed.schemaVersion === 1
    ? (migrateV1ToV2(parsed as unknown as Record<string, unknown>, now) as unknown as Record<string, unknown>)
    : parsed
  const base = emptyLibrary(typeof migrated.createdAt === 'string' ? migrated.createdAt : now)
  const settings = isRecord(migrated.settings) ? migrated.settings : {}
  const transcription = isRecord(settings.transcription) ? settings.transcription : {}
  const suggestionModel = isRecord(settings.suggestionModel) ? settings.suggestionModel : {}
  const collection = isRecord(settings.collection) ? settings.collection : {}
  const entries = asArray<Entry>(migrated.entries).map((entry) => ({
    ...entry,
    tags: Array.isArray(entry.tags) ? entry.tags : [],
    removedTags: Array.isArray(entry.removedTags) ? entry.removedTags : [],
  }))
  return {
    ...(migrated as unknown as LibraryData),
    schemaVersion: LIBRARY_SCHEMA_VERSION,
    revision: typeof migrated.revision === 'number' ? migrated.revision : 0,
    createdAt: base.createdAt,
    updatedAt: typeof migrated.updatedAt === 'string' ? migrated.updatedAt : now,
    entries,
    creators: asArray<Creator>(migrated.creators),
    categories: asArray<Category>(migrated.categories),
    tags: asArray<Tag>(migrated.tags),
    tasks: asArray<TaskRecord>(migrated.tasks),
    conversations: asArray<ConversationLink>(migrated.conversations),
    completedImports: asArray(migrated.completedImports),
    warnings: asArray<string>(migrated.warnings),
    ...(isRecord(migrated.migrationReport) ? { migrationReport: migrated.migrationReport as unknown as MigrationReport } : {}),
    maintenance: isRecord(migrated.maintenance)
      ? ({ leftoverCount: 0, ...(migrated.maintenance as object) } as MaintenanceState)
      : { leftoverCount: 0 },
    settings: {
      autoSuggest: typeof settings.autoSuggest === 'boolean' ? settings.autoSuggest : base.settings.autoSuggest,
      autoTag: typeof settings.autoTag === 'boolean' ? settings.autoTag : base.settings.autoTag,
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

export function findCategory(data: LibraryData, categoryId: string): Category | undefined {
  return data.categories.find((category) => category.id === categoryId)
}

export function findSuggestion(entry: Entry): CategorySuggestion | undefined {
  return entry.suggestion
}
