/**
 * Durable library store, sharded by source (schema version 4).
 *
 * One DSH profile owns one library. Entries live under their source
 * (platform → creator → entry); cross-cutting catalogs, settings and task
 * records are separate files. All reads still assemble the familiar in-memory
 * `LibraryData` view, while writes replace only changed shards.
 *
 * A commit first stages every changed shard under `journal/<txId>/`, then
 * atomically swaps `manifest.json` as the commit point, and finally installs
 * the staged files. Startup replays a committed-but-unfinished transaction and
 * discards uncommitted staging before reading any shard.
 */

import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { mkdir, rm } from 'node:fs/promises'
import { createHash, randomUUID } from 'node:crypto'
import { join } from 'node:path'
import {
  LIBRARY_SCHEMA_VERSION,
  credentialRefForId,
  isValidCredentialRef,
  migrateLegacyCredentialRef,
} from './types.js'
import type {
  AsrVocabularyTerm,
  CommentSnapshot,
  ConversationDirectoryRecord,
  ConversationLink,
  ConversationPreparation,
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
import {
  commitStoragePlan,
  createStoragePlan,
  emptyStorageLayout,
  legacyLibraryPath,
  quarantineLegacyFileSync,
  readManifestSync,
  readShardedSync,
  withStorageLock,
  writeInitialStore,
  type StorageLayout,
} from './sharded.js'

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
  conversationDirectories: ConversationDirectoryRecord[]
  conversationPreparations: ConversationPreparation[]
  settings: Settings
  maintenance: MaintenanceState
  /** Per-profile automatic ASR hotword vocabulary memory. Never user-edited. */
  asrVocabulary: AsrVocabularyTerm[]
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
  /** Default true. Tests may disable fsync while still using the journal. */
  durable?: boolean
}

/** A legacy credential reference rewritten while loading the library. */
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
          id: 'tencent-cloud-asr',
          kind: 'tencent-asr',
          label: '腾讯云录音文件识别',
          enabled: true,
          baseUrl: 'https://asr.tencentcloudapi.com',
          model: '16k_zh',
          credentialRef: credentialRefForId('tencent-asr'),
          timeoutMs: 600000,
        },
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
    conversationDirectories: [],
    conversationPreparations: [],
    settings: defaultSettings(),
    maintenance: { leftoverCount: 0 },
    asrVocabulary: [],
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
  /** Legacy path, kept for callers that display the library location. */
  readonly libraryPath: string
  readonly manifestPath: string
  readonly tmpDir: string
  /** Legacy refs rewritten at load; DSH credential entries still need moving. */
  readonly credentialRefMigrations: readonly CredentialRefMigration[]
  private data: LibraryData
  private layout: StorageLayout = emptyStorageLayout()
  private readonly now: () => string
  private readonly durable: boolean
  private readonly listeners = new Set<() => void>()
  private chain: Promise<unknown> = Promise.resolve()
  private initPromise: Promise<void> = Promise.resolve()
  private initError: unknown
  private initState: 'initializing' | 'migrating' | 'ready' | 'migration-failed' | 'recovery-failed' = 'ready'

  private constructor(
    options: StoreOptions,
    data: LibraryData,
    layout: StorageLayout,
    credentialRefMigrations: CredentialRefMigration[] = [],
  ) {
    this.dataDir = options.dataDir
    this.libraryPath = join(options.dataDir, 'library.json')
    this.manifestPath = join(options.dataDir, 'manifest.json')
    this.tmpDir = join(options.dataDir, 'tmp')
    this.now = options.now ?? (() => new Date().toISOString())
    this.durable = options.durable !== false
    this.data = data
    this.layout = layout
    this.credentialRefMigrations = credentialRefMigrations
  }

  /**
   * Async opener used by tests and embedders: resolves only after one-time
   * migration and credential-reference rewrites are durably finished.
   */
  static async open(options: StoreOptions): Promise<LibraryStore> {
    const store = LibraryStore.openSync(options)
    await store.ready()
    return store
  }

  /**
   * Synchronous opener for Cordis activation. Existing v3/v4 data is read before
   * returning so the first snapshot is immediately available. A legacy
   * library is also readable from memory immediately, while its one-time v3
   * migration runs in the background; writes wait for that migration.
   */
  static openSync(options: StoreOptions): LibraryStore {
    const dataDir = options.dataDir
    mkdirSync(dataDir, { recursive: true })
    mkdirSync(join(dataDir, 'tmp'), { recursive: true })
    const now = options.now?.() ?? new Date().toISOString()
    const manifestFile = join(dataDir, 'manifest.json')

    if (existsSync(manifestFile)) {
      // A v3 manifest always wins. A library.json next to it can only be a
      // downgrade artifact and must never overwrite the sharded tree.
      quarantineLegacyFileSync(dataDir, now)
      let manifest
      try {
        manifest = readManifestSync(dataDir)
      } catch (error) {
        throw new StoreError(error instanceof Error ? error.message : String(error))
      }
      if (manifest === undefined) throw new StoreError('manifest.json 不存在或不可读。')
      if (manifest.schemaVersion > LIBRARY_SCHEMA_VERSION) {
        throw new StoreError(
          `资料库结构版本 ${String(manifest.schemaVersion)} 比当前插件支持的 ${LIBRARY_SCHEMA_VERSION} 更新，已拒绝加载以免破坏数据。`,
        )
      }
      if (manifest.schemaVersion < 3) {
        throw new StoreError(`不支持的资料库结构版本 ${String(manifest.schemaVersion)}。`)
      }
      let read
      try {
        read = readShardedSync(dataDir, now)
      } catch (error) {
        throw new StoreError(error instanceof Error ? error.message : String(error))
      }
      const loaded = normalizeLoaded(read.raw, now)
      const before = structuredClone(loaded)
      const migrations = migrateStoredCredentialRefs(loaded)
      const upgradeStorage = manifest.schemaVersion < LIBRARY_SCHEMA_VERSION
      const store = new LibraryStore(options, loaded, read.layout, migrations)
      if (migrations.length > 0 || upgradeStorage) {
        loaded.revision = before.revision + 1
        loaded.updatedAt = now
        store.initState = 'initializing'
        // For a storage upgrade the diff baseline must be the on-disk shape
        // (old single-category entries), so every changed shard is rewritten.
        const baseline = upgradeStorage ? read.raw : before
        store.beginInit(store.persistDataChange(baseline, loaded, read.layout), 'recovery-failed')
      }
      return store
    }

    const legacyPath = legacyLibraryPath(dataDir)
    if (existsSync(legacyPath)) {
      let parsed: unknown
      let loadedVersion = 0
      try {
        const raw = readFileSync(legacyPath, 'utf8')
        parsed = JSON.parse(raw)
        if (isRecord(parsed) && typeof parsed.schemaVersion === 'number') loadedVersion = parsed.schemaVersion
      } catch (error) {
        const stamp = now.replace(/[:.]/g, '-')
        const backup = join(dataDir, `library.json.corrupt-${stamp}`)
        let warning = '原有 library.json 无法读取，当前启动使用空库。'
        try {
          copyFileSync(legacyPath, backup)
          warning = `原有 library.json 无法读取，已备份为 ${backup}，当前启动使用空库。`
        } catch {
          warning = '原有 library.json 无法读取，且备份失败；当前启动使用空库。'
        }
        rmSync(legacyPath, { force: true })
        const fresh = emptyLibrary(now)
        fresh.warnings = [warning]
        const store = new LibraryStore(options, fresh, emptyStorageLayout(), [])
        store.initState = 'migrating'
        store.beginInit(store.initializeFresh(), 'migration-failed')
        return store
      }

      let data: LibraryData
      try {
        data = normalizeLoaded(parsed, now)
      } catch (error) {
        throw new StoreError(error instanceof Error ? error.message : String(error), { cause: error })
      }
      if (loadedVersion > LIBRARY_SCHEMA_VERSION) {
        throw new StoreError(
          `library.json 的版本 ${String(loadedVersion)} 比当前插件支持的 ${LIBRARY_SCHEMA_VERSION} 更新，已拒绝加载以免破坏数据。`,
        )
      }
      mkdirSync(join(dataDir, 'backups'), { recursive: true })
      const stamp = `${now.replace(/[:.]/g, '-')}-${randomUUID().slice(0, 6)}`
      const backupPath = join(dataDir, 'backups', `library.pre-v3-${stamp}.json`)
      copyFileSync(legacyPath, backupPath)
      if (loadedVersion === 1 && data.migrationReport !== undefined) {
        data.migrationReport.backupPath = backupPath
      }
      const migrations = migrateStoredCredentialRefs(data)
      if (migrations.length > 0) {
        data.revision += 1
        data.updatedAt = now
      }
      const store = new LibraryStore(options, data, emptyStorageLayout(), migrations)
      store.initState = 'migrating'
      store.beginInit(store.finishLegacyMigration(), 'migration-failed')
      return store
    }

    const fresh = emptyLibrary(now)
    const store = new LibraryStore(options, fresh, emptyStorageLayout(), [])
    store.initState = 'migrating'
    store.beginInit(store.initializeFresh(), 'migration-failed')
    return store
  }

  /** Current durable publication state; useful for diagnostics and tests. */
  get storageState(): 'initializing' | 'migrating' | 'ready' | 'migration-failed' | 'recovery-failed' {
    return this.initState
  }

  /** Wait for initial loading/migration and surface any failure. */
  async ready(): Promise<void> {
    await this.initPromise
    if (this.initError !== undefined) throw this.initError
  }

  private beginInit(task: Promise<void>, failureState: 'migration-failed' | 'recovery-failed'): void {
    this.initPromise = task
      .then(() => {
        // A concurrent startup credential rewrite may have already set ready.
        if (this.initState !== 'ready') this.initState = 'ready'
        this.emit()
      })
      .catch((error: unknown) => {
        this.initError = error
        this.initState = failureState
        this.emit()
        throw error
      })
    // `openSync` cannot await; attach a no-op rejection handler so an early
    // migration failure does not become an unhandled rejection. `open()` and
    // every write still observe the rejection through the original promise.
    void this.initPromise.catch(() => undefined)
  }

  private async initializeFresh(): Promise<void> {
    this.layout = await withStorageLock(this.dataDir, () =>
      writeInitialStore(this.dataDir, this.data, this.durable),
    )
  }

  private async finishLegacyMigration(): Promise<void> {
    const layout = await withStorageLock(this.dataDir, () =>
      writeInitialStore(this.dataDir, this.data, this.durable),
    )
    this.layout = layout
    await rm(this.libraryPath, { force: true })
  }

  private async persistDataChange(before: LibraryData, after: LibraryData, layout: StorageLayout): Promise<void> {
    const plan = createStoragePlan(before, after, layout)
    await withStorageLock(this.dataDir, () =>
      commitStoragePlan(this.dataDir, plan, after.revision, after.updatedAt, this.durable),
    )
    this.layout = plan.nextLayout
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

  private async readyForWrite(): Promise<void> {
    await this.ready()
  }

  /**
   * Apply one atomic change. The callback runs against a clone; the returned
   * value is handed to the caller only after the new revision is durably
   * committed. Only shards whose content changed are written.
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
    await this.readyForWrite()
    const before = this.data
    const draft = structuredClone(before)
    const result = await mutator(draft)
    draft.revision = before.revision + 1
    draft.updatedAt = this.now()
    draft.schemaVersion = LIBRARY_SCHEMA_VERSION
    const plan = createStoragePlan(before, draft, this.layout)
    try {
      await withStorageLock(this.dataDir, () =>
        commitStoragePlan(this.dataDir, plan, draft.revision, draft.updatedAt, this.durable),
      )
    } catch (error) {
      this.initError = error
      this.initState = 'recovery-failed'
      this.emit()
      throw new StoreError(
        `写入资料库失败，已停止继续写入以避免混合版本：${error instanceof Error ? error.message : String(error)}`,
        { cause: error },
      )
    }
    this.data = draft
    this.layout = plan.nextLayout
    this.emit()
    return result
  }

  /** Wait until queued mutations have settled (used by tests and shutdown). */
  async flush(): Promise<void> {
    await this.chain
  }

  async close(): Promise<void> {
    try {
      await this.initPromise
    } catch {
      // If initialization failed there is no in-flight write left to wait for.
    }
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
  const migrated =
    parsed.schemaVersion === 1
      ? (migrateV1ToV2(parsed as unknown as Record<string, unknown>, now) as unknown as Record<string, unknown>)
      : parsed
  const base = emptyLibrary(typeof migrated.createdAt === 'string' ? migrated.createdAt : now)
  const settings = isRecord(migrated.settings) ? migrated.settings : {}
  const transcription = isRecord(settings.transcription) ? settings.transcription : {}
  const suggestionModel = isRecord(settings.suggestionModel) ? settings.suggestionModel : {}
  const collection = isRecord(settings.collection) ? settings.collection : {}
  const migratingFromBeforeV5 =
    typeof parsed.schemaVersion === 'number' && parsed.schemaVersion < LIBRARY_SCHEMA_VERSION
  const providerList = Array.isArray(transcription.providers)
    ? (transcription.providers as Settings['transcription']['providers'])
    : base.settings.transcription.providers
  const providers: Settings['transcription']['providers'] = providerList.map((provider) => provider)
  if (migratingFromBeforeV5 && !providers.some((provider) => provider.kind === 'tencent-asr')) {
    providers.unshift({
      id: 'tencent-cloud-asr',
      kind: 'tencent-asr',
      label: '腾讯云录音文件识别',
      enabled: true,
      baseUrl: 'https://asr.tencentcloudapi.com',
      model: '16k_zh',
      credentialRef: credentialRefForId('tencent-asr'),
      timeoutMs: 600000,
    })
  }
  const entries = asArray<Entry & { categoryId?: unknown }>(migrated.entries).map((rawEntry) => {
    const legacyId = typeof rawEntry.categoryId === 'string' ? rawEntry.categoryId : undefined
    const ids = Array.isArray(rawEntry.categoryIds)
      ? rawEntry.categoryIds.filter((id): id is string => typeof id === 'string' && id !== '')
      : legacyId !== undefined && legacyId !== ''
        ? [legacyId]
        : []
    const categoryIds = [...new Set(ids)]
    const { categoryId: _legacyCategoryId, ...entry } = rawEntry
    const categorySource: Entry['categorySource'] =
      entry.categorySource === 'adopted' || entry.categorySource === 'manual'
        ? entry.categorySource
        : categoryIds.length > 0
          ? 'manual'
          : 'uncategorized'
    return {
      ...entry,
      categoryIds,
      categorySource,
      tags: Array.isArray(entry.tags) ? entry.tags : [],
      removedTags: Array.isArray(entry.removedTags) ? entry.removedTags : [],
    }
  })
  const conversationWorkspace =
    isRecord(settings.conversationWorkspace) &&
    typeof settings.conversationWorkspace.root === 'string' &&
    settings.conversationWorkspace.root !== ''
      ? {
          root: settings.conversationWorkspace.root,
          boundAt:
            typeof settings.conversationWorkspace.boundAt === 'string'
              ? settings.conversationWorkspace.boundAt
              : now,
        }
      : undefined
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
    conversationDirectories: asArray<ConversationDirectoryRecord>(migrated.conversationDirectories),
    conversationPreparations: asArray<ConversationPreparation>(migrated.conversationPreparations),
    completedImports: asArray(migrated.completedImports),
    warnings: asArray<string>(migrated.warnings),
    ...(isRecord(migrated.migrationReport)
      ? { migrationReport: migrated.migrationReport as unknown as MigrationReport }
      : {}),
    maintenance: isRecord(migrated.maintenance)
      ? ({ leftoverCount: 0, ...(migrated.maintenance as object) } as MaintenanceState)
      : { leftoverCount: 0 },
    asrVocabulary: normalizeVocabulary(asArray<unknown>(migrated.asrVocabulary)),
    settings: {
      autoSuggest: typeof settings.autoSuggest === 'boolean' ? settings.autoSuggest : base.settings.autoSuggest,
      autoTag: typeof settings.autoTag === 'boolean' ? settings.autoTag : base.settings.autoTag,
      autoPresentation:
        typeof settings.autoPresentation === 'boolean' ? settings.autoPresentation : base.settings.autoPresentation,
      suggestionModel:
        suggestionModel.mode === 'custom' || suggestionModel.mode === 'follow-default'
          ? (suggestionModel as unknown as Settings['suggestionModel'])
          : base.settings.suggestionModel,
      transcription: { providers },
      collection: collection as Settings['collection'],
      tempMedia: { autoCleanup: true },
      ...(conversationWorkspace !== undefined ? { conversationWorkspace } : {}),
    },
  }
}

function normalizeVocabulary(raw: unknown[]): AsrVocabularyTerm[] {
  const out: AsrVocabularyTerm[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    if (!isRecord(item)) continue
    if (typeof item.term !== 'string' || typeof item.normalized !== 'string') continue
    const term = item.term.trim()
    const normalized = item.normalized.trim()
    if (term === '' || normalized === '' || seen.has(normalized)) continue
    const sources = Array.isArray(item.sources)
      ? item.sources.filter(
          (source): source is AsrVocabularyTerm['sources'][number] =>
            source === 'title' ||
            source === 'hashtag' ||
            source === 'author' ||
            source === 'note' ||
            source === 'creator' ||
            source === 'library' ||
            source === 'llm',
        )
      : []
    if (sources.length === 0) continue
    seen.add(normalized)
    const now = typeof item.firstSeenAt === 'string' ? item.firstSeenAt : new Date().toISOString()
    const termEntry: AsrVocabularyTerm = {
      term,
      normalized,
      sources: [...new Set(sources)],
      seenCount: typeof item.seenCount === 'number' && Number.isFinite(item.seenCount) ? Math.max(1, Math.floor(item.seenCount)) : 1,
      injected: typeof item.injected === 'number' && Number.isFinite(item.injected) ? Math.max(0, Math.floor(item.injected)) : 0,
      hits: typeof item.hits === 'number' && Number.isFinite(item.hits) ? Math.max(0, Math.floor(item.hits)) : 0,
      firstSeenAt: now,
      lastSeenAt: typeof item.lastSeenAt === 'string' ? item.lastSeenAt : now,
    }
    if (Array.isArray(item.creatorIds)) {
      const creatorIds = item.creatorIds.filter((id): id is string => typeof id === 'string' && id !== '').slice(0, 8)
      if (creatorIds.length > 0) termEntry.creatorIds = [...new Set(creatorIds)]
    }
    if (typeof item.lastInjectedAt === 'string') termEntry.lastInjectedAt = item.lastInjectedAt
    out.push(termEntry)
  }
  return out.slice(0, 3000)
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
