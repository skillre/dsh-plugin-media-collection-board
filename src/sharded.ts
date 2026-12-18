/**
 * Internal sharded storage format (schema version 4; reads v3 and migrates it).
 *
 * The on-disk tree is grouped by source:
 *
 *   sources/<platform>/creators/<creator-dir>/entries/<entry-dir>/
 *
 * Each entry separates its mutable metadata (`entry.json`) from transcript,
 * presentation and comment snapshots. Cross-cutting catalogs and task files
 * live outside `sources/`. Nothing in this module is exposed to the browser.
 */

import { createHash, randomUUID } from 'node:crypto'
import {
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { mkdir, open, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'
import {
  LIBRARY_SCHEMA_VERSION,
  type CommentSnapshot,
  type ConversationDirectoryRecord,
  type ConversationLink,
  type ConversationPreparation,
  type Creator,
  type Entry,
  type EntryPresentation,
  type MaintenanceState,
  type Settings,
  type Tag,
  type TaskRecord,
  type TranscriptView,
} from './types.js'
import type { LibraryData } from './store.js'

export const MANIFEST_FILE = 'manifest.json'
const LEGACY_LIBRARY_FILE = 'library.json'
const SHARD_FORMAT = LIBRARY_SCHEMA_VERSION

export interface ManifestRecord {
  schemaVersion: number
  revision: number
  updatedAt: string
  committedTx?: string | null
}

export interface CreatorDirRecord {
  platform: string
  dir: string
}

export interface StorageLayout {
  creatorDirs: Record<string, CreatorDirRecord>
  entryDirs: Record<string, string>
  taskFiles: Record<string, string>
}

export function emptyStorageLayout(): StorageLayout {
  return { creatorDirs: {}, entryDirs: {}, taskFiles: {} }
}

export interface PlannedWrite {
  path: string
  content: string
}

export interface StoragePlan {
  writes: PlannedWrite[]
  deletes: string[]
  deleteDirs: string[]
  nextLayout: StorageLayout
}

const localLocks = new Set<string>()

function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException | undefined)?.code === 'EPERM'
  }
}

/**
 * Best-effort single-writer guard shared by processes (PID lock file) and by
 * multiple store instances in one process. Reads remain unrestricted. A stale
 * lock left by a crashed process is reclaimed once its PID is gone.
 */
export async function withStorageLock<T>(dataDir: string, operation: () => Promise<T>): Promise<T> {
  const key = resolve(dataDir)
  if (localLocks.has(key)) throw new Error('另一个收藏看板操作正在写入资料库，请稍后重试。')
  localLocks.add(key)
  const lockPath = join(key, '.write.lock')
  const token = randomUUID()
  let acquired = false
  try {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const handle = await open(lockPath, 'wx')
        try {
          await handle.writeFile(JSON.stringify({ pid: process.pid, token, at: Date.now() }), 'utf8')
        } finally {
          await handle.close()
        }
        acquired = true
        break
      } catch (error) {
        const code = (error as NodeJS.ErrnoException | undefined)?.code
        if (code !== 'EEXIST' || attempt === 2) throw error
        let holder: { pid?: unknown; token?: unknown } | undefined
        try {
          holder = JSON.parse(await readFile(lockPath, 'utf8')) as { pid?: unknown; token?: unknown }
        } catch {
          holder = undefined
        }
        if (typeof holder?.pid === 'number' && holder.pid !== process.pid && processAlive(holder.pid)) {
          throw new Error('另一个 DSH 进程正在写入这个收藏看板资料库，请关闭后再试。')
        }
        await rm(lockPath, { force: true })
      }
    }
    if (!acquired) throw new Error('无法取得资料库写入锁。')
    return await operation()
  } finally {
    if (acquired) {
      try {
        const current = JSON.parse(await readFile(lockPath, 'utf8')) as { token?: unknown }
        if (current.token === token) await rm(lockPath, { force: true })
      } catch {
        /* a crashed/overwritten lock is reclaimed by the next writer */
      }
    }
    localLocks.delete(key)
  }
}

function json(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`
}

function canonical(value: unknown): string {
  if (value === undefined) return 'undefined'
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  const record = value as Record<string, unknown>
  return `{${Object.keys(record)
    .sort()
    .filter((key) => record[key] !== undefined)
    .map((key) => `${JSON.stringify(key)}:${canonical(record[key])}`)
    .join(',')}}`
}

function same(a: unknown, b: unknown): boolean {
  return canonical(a) === canonical(b)
}

function digest(value: string, length = 10): string {
  return createHash('sha256').update(value).digest('hex').slice(0, length)
}

function safeFileName(value: string): string {
  if (/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(value)) return value
  return `id-${digest(value, 20)}`
}

function safeStorageLabel(value: string | undefined, fallback = '未命名'): string {
  let s = (value ?? '').normalize('NFKC').trim()
  s = s.replace(/[<>:"/\\|?*\u0000-\u001f\u007f]+/g, '-').replace(/\s+/g, ' ').replace(/^\.+/, '').replace(/[. ]+$/g, '')
  const chars = Array.from(s)
  s = chars.length > 34 ? chars.slice(0, 34).join('') : s
  if (s === '' || s === '.' || s === '..') s = fallback
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(s)) s = `_${s}`
  return s
}

function platformFolder(platform: string): string {
  const cleaned = (platform ?? '')
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-+/g, '-')
  return cleaned !== '' ? cleaned.slice(0, 32) : `platform-${digest(platform ?? '', 8)}`
}

function creatorFile(record: CreatorDirRecord): string {
  return `sources/${record.platform}/creators/${record.dir}/creator.json`
}

function creatorEntriesDir(record: CreatorDirRecord): string {
  return `sources/${record.platform}/creators/${record.dir}/entries`
}

function entryCore(entry: Entry): Omit<Entry, 'transcript' | 'commentSnapshots' | 'presentation'> {
  const { transcript: _transcript, commentSnapshots: _comments, presentation: _presentation, ...core } = entry
  return core
}

function commentFile(snapshotId: string): string {
  return `${digest(snapshotId, 20)}.json`
}

function entryWriteAll(writes: PlannedWrite[], dir: string, entry: Entry): void {
  writes.push({ path: `${dir}/entry.json`, content: json(entryCore(entry)) })
  if (entry.transcript !== undefined) writes.push({ path: `${dir}/transcript.json`, content: json(entry.transcript) })
  if (entry.presentation !== undefined) {
    writes.push({ path: `${dir}/presentation.json`, content: json(entry.presentation) })
  }
  if (entry.commentSnapshots.length > 0) {
    writes.push({ path: `${dir}/comments/index.json`, content: json({ ids: entry.commentSnapshots.map((snapshot) => snapshot.id) }) })
    for (const snapshot of entry.commentSnapshots) {
      writes.push({ path: `${dir}/comments/${commentFile(snapshot.id)}`, content: json(snapshot) })
    }
  }
}

function commentMap(snapshots: readonly CommentSnapshot[]): Map<string, CommentSnapshot> {
  return new Map(snapshots.map((snapshot) => [snapshot.id, snapshot]))
}

function entryDiff(
  writes: PlannedWrite[],
  deletes: string[],
  dir: string,
  before: Entry,
  after: Entry,
): void {
  if (!same(entryCore(before), entryCore(after))) {
    writes.push({ path: `${dir}/entry.json`, content: json(entryCore(after)) })
  }
  if (!same(before.transcript, after.transcript)) {
    if (after.transcript === undefined) deletes.push(`${dir}/transcript.json`)
    else writes.push({ path: `${dir}/transcript.json`, content: json(after.transcript) })
  }
  if (!same(before.presentation, after.presentation)) {
    if (after.presentation === undefined) deletes.push(`${dir}/presentation.json`)
    else writes.push({ path: `${dir}/presentation.json`, content: json(after.presentation) })
  }
  if (!same(before.commentSnapshots, after.commentSnapshots)) {
    const oldMap = commentMap(before.commentSnapshots)
    const newMap = commentMap(after.commentSnapshots)
    for (const snapshot of after.commentSnapshots) {
      if (!oldMap.has(snapshot.id) || !same(oldMap.get(snapshot.id), snapshot)) {
        writes.push({ path: `${dir}/comments/${commentFile(snapshot.id)}`, content: json(snapshot) })
      }
    }
    for (const snapshot of before.commentSnapshots) {
      if (!newMap.has(snapshot.id)) deletes.push(`${dir}/comments/${commentFile(snapshot.id)}`)
    }
    if (after.commentSnapshots.length > 0) {
      writes.push({ path: `${dir}/comments/index.json`, content: json({ ids: after.commentSnapshots.map((snapshot) => snapshot.id) }) })
    } else {
      deletes.push(`${dir}/comments/index.json`)
    }
  }
}

function allocateCreatorDir(name: string, id: string, platform: string, used: Set<string>): string {
  const base = safeStorageLabel(name, '博主')
  for (const length of [8, 12, 16, 24, 32]) {
    const candidate = `${base}--${digest(id, length)}`
    if (!used.has(`${platform}/${candidate.toLowerCase()}`)) {
      used.add(`${platform}/${candidate.toLowerCase()}`)
      return candidate
    }
  }
  let n = 2
  while (true) {
    const candidate = `${base}--${digest(id, 32)}-${n}`
    if (!used.has(`${platform}/${candidate.toLowerCase()}`)) {
      used.add(`${platform}/${candidate.toLowerCase()}`)
      return candidate
    }
    n += 1
  }
}

function computeNextLayout(after: LibraryData, oldLayout: StorageLayout): StorageLayout {
  const creatorDirs: Record<string, CreatorDirRecord> = {}
  const used = new Set<string>()
  for (const record of Object.values(oldLayout.creatorDirs)) used.add(`${record.platform}/${record.dir.toLowerCase()}`)
  for (const creator of after.creators) {
    const old = oldLayout.creatorDirs[creator.id]
    const platform = platformFolder(creator.platform)
    const dir = old?.dir ?? allocateCreatorDir(creator.name, creator.id, platform, used)
    used.add(`${platform}/${dir.toLowerCase()}`)
    creatorDirs[creator.id] = { platform, dir }
  }
  const creatorsById = new Map(after.creators.map((creator) => [creator.id, creator]))
  const entryDirs: Record<string, string> = {}
  for (const entry of after.entries) {
    const creator = entry.creatorId === undefined ? undefined : creatorsById.get(entry.creatorId)
    let dir: string
    if (creator !== undefined && creatorDirs[creator.id] !== undefined) {
      dir = `${creatorEntriesDir(creatorDirs[creator.id]!)}/${safeFileName(entry.id)}`
    } else {
      dir = `sources/${platformFolder(entry.platform)}/unresolved/entries/${safeFileName(entry.id)}`
    }
    entryDirs[entry.id] = dir
  }
  const taskFiles: Record<string, string> = {}
  for (const task of after.tasks) {
    taskFiles[task.id] = oldLayout.taskFiles[task.id] ?? `tasks/${safeFileName(task.id)}.json`
  }
  return { creatorDirs, entryDirs, taskFiles }
}

/**
 * Compare two in-memory library states and describe only the files whose
 * content must change. `before === null` builds a full initial layout.
 */
export function createStoragePlan(
  before: LibraryData | null,
  after: LibraryData,
  oldLayout: StorageLayout,
): StoragePlan {
  const writes: PlannedWrite[] = []
  const deletes: string[] = []
  const deleteDirs: string[] = []
  const force = before === null
  const nextLayout = computeNextLayout(after, oldLayout)

  // Cross-cutting catalogs -------------------------------------------------
  if (force || !same(before.categories, after.categories)) {
    writes.push({ path: 'catalogs/categories.json', content: json({ categories: after.categories }) })
  }
  if (force || !same(before.tags, after.tags)) {
    writes.push({ path: 'catalogs/tags.json', content: json({ tags: after.tags }) })
  }
  if (force || !same(before.conversations, after.conversations)) {
    writes.push({ path: 'catalogs/conversation-links.json', content: json({ conversations: after.conversations }) })
  }
  if (force || !same(before.conversationDirectories, after.conversationDirectories)) {
    writes.push({
      path: 'catalogs/conversation-directories.json',
      content: json({ directories: after.conversationDirectories }),
    })
  }
  if (force || !same(before.conversationPreparations, after.conversationPreparations)) {
    writes.push({
      path: 'catalogs/conversation-preparations.json',
      content: json({ preparations: after.conversationPreparations }),
    })
  }
  if (force || !same(before.completedImports, after.completedImports)) {
    writes.push({ path: 'catalogs/imports.json', content: json({ completedImports: after.completedImports }) })
  }
  const meta = (data: LibraryData): Record<string, unknown> => ({
    createdAt: data.createdAt,
    warnings: data.warnings,
    ...(data.migrationReport !== undefined ? { migrationReport: data.migrationReport } : {}),
  })
  if (force || !same(meta(before), meta(after))) {
    writes.push({ path: 'catalogs/meta.json', content: json(meta(after)) })
  }
  const settingsBlob = (data: LibraryData): { settings: Settings; maintenance: MaintenanceState } => ({
    settings: data.settings,
    maintenance: data.maintenance,
  })
  if (force || !same(settingsBlob(before), settingsBlob(after))) {
    writes.push({ path: 'settings.json', content: json(settingsBlob(after)) })
  }
  if (force || !same(before.asrVocabulary, after.asrVocabulary)) {
    writes.push({ path: 'catalogs/asr-vocabulary.json', content: json({ terms: after.asrVocabulary }) })
  }

  // Tasks -------------------------------------------------------------------
  const oldTasks = before === null ? new Map<string, TaskRecord>() : new Map(before.tasks.map((task) => [task.id, task]))
  const newTaskIds = new Set(after.tasks.map((task) => task.id))
  for (const task of after.tasks) {
    const old = oldTasks.get(task.id)
    const oldPath = oldLayout.taskFiles[task.id]
    const newPath = nextLayout.taskFiles[task.id]!
    if (force || old === undefined || !same(old, task) || oldPath !== newPath) {
      writes.push({ path: newPath, content: json({ task }) })
    }
  }
  for (const oldTask of oldTasks.keys()) {
    if (!newTaskIds.has(oldTask)) {
      const path = oldLayout.taskFiles[oldTask]
      if (path !== undefined) deletes.push(path)
    }
  }

  // Creators ---------------------------------------------------------------
  const oldCreators = before === null ? new Map<string, Creator>() : new Map(before.creators.map((item) => [item.id, item]))
  const newCreatorIds = new Set(after.creators.map((item) => item.id))
  for (const creator of after.creators) {
    const newPath = creatorFile(nextLayout.creatorDirs[creator.id]!)
    const oldLayoutRecord = oldLayout.creatorDirs[creator.id]
    const oldPath = oldLayoutRecord === undefined ? undefined : creatorFile(oldLayoutRecord)
    const old = oldCreators.get(creator.id)
    if (force || old === undefined || !same(old, creator) || oldPath !== newPath) {
      writes.push({ path: newPath, content: json(creator) })
    }
    if (oldPath !== undefined && oldPath !== newPath) deletes.push(oldPath)
  }
  for (const oldId of oldCreators.keys()) {
    if (!newCreatorIds.has(oldId)) {
      const rec = oldLayout.creatorDirs[oldId]
      if (rec !== undefined) deletes.push(creatorFile(rec))
    }
  }

  // Entries ----------------------------------------------------------------
  const oldEntries = before === null ? new Map<string, Entry>() : new Map(before.entries.map((entry) => [entry.id, entry]))
  const newEntryIds = new Set(after.entries.map((entry) => entry.id))
  for (const entry of after.entries) {
    const newDir = nextLayout.entryDirs[entry.id]!
    const oldDir = oldLayout.entryDirs[entry.id]
    const old = oldEntries.get(entry.id)
    if (force || old === undefined || oldDir === undefined || oldDir !== newDir) {
      entryWriteAll(writes, newDir, entry)
      if (oldDir !== undefined && oldDir !== newDir) deleteDirs.push(oldDir)
    } else {
      entryDiff(writes, deletes, newDir, old, entry)
    }
  }
  for (const oldId of oldEntries.keys()) {
    if (!newEntryIds.has(oldId)) {
      const oldDir = oldLayout.entryDirs[oldId]
      if (oldDir !== undefined) deleteDirs.push(oldDir)
    }
  }

  return { writes, deletes, deleteDirs, nextLayout }
}

function toFsPath(dataDir: string, relPath: string): string {
  return join(dataDir, ...relPath.split('/'))
}

function hashContent(content: string): string {
  return createHash('sha256').update(content).digest('hex')
}

interface JournalPlan {
  txId: string
  revision: number
  updatedAt: string
  writes: { path: string; stage: string; sha256: string }[]
  deletes: string[]
  deleteDirs: string[]
}

function readJsonOrUndefined(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as unknown
  } catch (error) {
    if ((error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT') return undefined
    throw error
  }
}

function fsyncDirSync(directory: string): void {
  try {
    const fd = openSync(directory, 'r')
    try {
      fsyncSync(fd)
    } finally {
      closeSync(fd)
    }
  } catch {
    // Directory fsync is a best-effort durability improvement; unavailable on
    // some filesystems and Windows.
  }
}

async function fsyncDir(directory: string): Promise<void> {
  try {
    const handle = await open(directory, 'r')
    try {
      await handle.sync()
    } finally {
      await handle.close()
    }
  } catch {
    // see fsyncDirSync
  }
}

async function writeFileFsync(file: string, content: string, durable = true): Promise<void> {
  await mkdir(dirname(file), { recursive: true })
  if (!durable) {
    await writeFile(file, content, 'utf8')
    return
  }
  const handle = await open(file, 'w')
  try {
    await handle.writeFile(content, 'utf8')
    await handle.sync()
  } finally {
    await handle.close()
  }
}

async function atomicWriteFsync(file: string, content: string, durable = true): Promise<void> {
  await mkdir(dirname(file), { recursive: true })
  const tmp = `${file}.${randomUUID()}.tmp`
  try {
    await writeFileFsync(tmp, content, durable)
    await rename(tmp, file)
    if (durable) await fsyncDir(dirname(file))
  } catch (error) {
    await rm(tmp, { force: true }).catch(() => undefined)
    throw error
  }
}

async function installPlanWrites(
  dataDir: string,
  writes: readonly PlannedWrite[],
  durable = true,
): Promise<void> {
  for (const write of writes) {
    await atomicWriteFsync(toFsPath(dataDir, write.path), write.content, durable)
  }
}

async function applyJournal(
  dataDir: string,
  journalDir: string,
  plan: JournalPlan,
  durable = true,
): Promise<void> {
  for (const op of plan.writes) {
    const stage = join(journalDir, op.stage)
    const content = await readFile(stage, 'utf8')
    if (hashContent(content) !== op.sha256) {
      throw new Error(`事务 ${plan.txId} 的暂存文件校验失败：${op.path}`)
    }
    await atomicWriteFsync(toFsPath(dataDir, op.path), content, durable)
  }
  for (const rel of plan.deletes) await rm(toFsPath(dataDir, rel), { force: true })
  for (const rel of plan.deleteDirs) await rm(toFsPath(dataDir, rel), { recursive: true, force: true })
}

function applyJournalSync(dataDir: string, journalDir: string, plan: JournalPlan): void {
  for (const op of plan.writes) {
    const content = readFileSync(join(journalDir, op.stage), 'utf8')
    if (hashContent(content) !== op.sha256) {
      throw new Error(`事务 ${plan.txId} 的暂存文件校验失败：${op.path}`)
    }
    const target = toFsPath(dataDir, op.path)
    mkdirSync(dirname(target), { recursive: true })
    const tmp = `${target}.${randomUUID()}.recover.tmp`
    writeFileSync(tmp, content, 'utf8')
    try {
      const fd = openSync(tmp, 'r+')
      try {
        fsyncSync(fd)
      } finally {
        closeSync(fd)
      }
    } catch {
      // best effort
    }
    renameSync(tmp, target)
    fsyncDirSync(dirname(target))
  }
  for (const rel of plan.deletes) rmSync(toFsPath(dataDir, rel), { force: true })
  for (const rel of plan.deleteDirs) rmSync(toFsPath(dataDir, rel), { recursive: true, force: true })
}

function readJournalPlans(dataDir: string): { dir: string; plan: JournalPlan }[] {
  const root = join(dataDir, 'journal')
  let names: string[]
  try {
    names = readdirSync(root).filter((name) => !name.startsWith('.'))
  } catch {
    return []
  }
  const out: { dir: string; plan: JournalPlan }[] = []
  for (const name of names) {
    const dir = join(root, name)
    try {
      if (!statSync(dir).isDirectory()) continue
      const parsed = JSON.parse(readFileSync(join(dir, 'plan.json'), 'utf8')) as JournalPlan
      if (typeof parsed.txId !== 'string') continue
      out.push({ dir, plan: parsed })
    } catch {
      // An unreadable journal can never have been committed by this writer;
      // leave it aside for inspection instead of blocking a working library.
      try {
        renameSync(dir, `${dir}.invalid-${Date.now()}`)
      } catch {
        /* ignore */
      }
    }
  }
  return out
}

/**
 * Recover a previously committed but not yet fully installed mutation, or
 * discard uncommitted staging. Runs before any shard is read.
 */
export function recoverPendingTransactionsSync(dataDir: string): void {
  const manifest = readManifestSync(dataDir)
  for (const { dir, plan } of readJournalPlans(dataDir)) {
    if (manifest !== undefined && manifest.committedTx === plan.txId && manifest.revision === plan.revision) {
      applyJournalSync(dataDir, dir, plan)
    }
    // Any journal whose tx is not the manifest's commit point is either
    // uncommitted or stale (a newer commit means an older journal was already
    // installed before the writer was allowed to move on).
    rmSync(dir, { recursive: true, force: true })
  }
}

export function readManifestSync(dataDir: string): ManifestRecord | undefined {
  const file = join(dataDir, MANIFEST_FILE)
  if (!existsSync(file)) return undefined
  const parsed = readJsonOrUndefined(file) as Partial<ManifestRecord> | undefined
  if (parsed === undefined || typeof parsed.schemaVersion !== 'number' || typeof parsed.revision !== 'number') {
    throw new Error(`manifest.json 无法解析或缺少版本信息：${file}`)
  }
  return {
    schemaVersion: parsed.schemaVersion,
    revision: parsed.revision,
    updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    committedTx: typeof parsed.committedTx === 'string' ? parsed.committedTx : null,
  }
}

async function commitPlanAsync(
  dataDir: string,
  plan: StoragePlan,
  revision: number,
  updatedAt: string,
  durable = true,
): Promise<void> {
  const txId = `tx_${randomUUID()}`
  const journalDir = join(dataDir, 'journal', txId)
  const newDir = join(journalDir, 'new')
  await mkdir(newDir, { recursive: true })
  const ops: JournalPlan['writes'] = []
  try {
    for (let index = 0; index < plan.writes.length; index += 1) {
      const write = plan.writes[index]!
      const stage = `new/${index}.json`
      await writeFileFsync(join(journalDir, stage), write.content, durable)
      ops.push({ path: write.path, stage, sha256: hashContent(write.content) })
    }
    const journal: JournalPlan = {
      txId,
      revision,
      updatedAt,
      writes: ops,
      deletes: plan.deletes,
      deleteDirs: plan.deleteDirs,
    }
    await writeFileFsync(join(journalDir, 'plan.json'), json(journal), durable)
    if (durable) {
      await fsyncDir(newDir)
      await fsyncDir(journalDir)
    }
    const manifest: ManifestRecord = {
      schemaVersion: SHARD_FORMAT,
      revision,
      updatedAt,
      committedTx: txId,
    }
    // This atomic manifest swap is the commit point. Before it no target file
    // was touched; after it startup recovery may replay the journal.
    await atomicWriteFsync(join(dataDir, MANIFEST_FILE), json(manifest), durable)
    await applyJournal(dataDir, journalDir, journal, durable)
    await rm(journalDir, { recursive: true, force: true })
  } catch (error) {
    // If the manifest never committed, discard the staging. If it did commit,
    // leave the journal for startup replay and surface the failure.
    try {
      const manifest = readManifestSync(dataDir)
      if (manifest?.committedTx !== txId) await rm(journalDir, { recursive: true, force: true })
    } catch {
      /* leave it */
    }
    throw error
  }
}

export async function commitStoragePlan(
  dataDir: string,
  plan: StoragePlan,
  revision: number,
  updatedAt: string,
  durable = true,
): Promise<void> {
  await commitPlanAsync(dataDir, plan, revision, updatedAt, durable)
}

export async function writeInitialStore(dataDir: string, data: LibraryData, durable = true): Promise<StorageLayout> {
  const plan = createStoragePlan(null, data, emptyStorageLayout())
  // Initial creation/migration writes every shard to its final location first.
  // Only then does the manifest exist, so a v3 manifest always implies a
  // complete tree.
  await installPlanWrites(dataDir, plan.writes, durable)
  const manifest: ManifestRecord = {
    schemaVersion: SHARD_FORMAT,
    revision: data.revision,
    updatedAt: data.updatedAt,
    committedTx: null,
  }
  await atomicWriteFsync(join(dataDir, MANIFEST_FILE), json(manifest), durable)
  return plan.nextLayout
}

function dirsSync(root: string): string[] {
  try {
    return readdirSync(root, { withFileTypes: true })
      .filter((item) => item.isDirectory())
      .map((item) => item.name)
  } catch {
    return []
  }
}

function filesSync(root: string): string[] {
  try {
    return readdirSync(root, { withFileTypes: true })
      .filter((item) => item.isFile())
      .map((item) => item.name)
  } catch {
    return []
  }
}

interface ReadContext {
  now: string
  warnings: string[]
}

function readJsonShard(file: string, ctx: ReadContext): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as unknown
  } catch (error) {
    const code = (error as NodeJS.ErrnoException | undefined)?.code
    if (code === 'ENOENT') return undefined
    try {
      renameSync(file, `${file}.corrupt-${ctx.now.replace(/[:.]/g, '-')}`)
    } catch {
      /* ignore */
    }
    ctx.warnings.push(`无法读取 ${relative(process.cwd(), file)}，已保留损坏文件并跳过。`)
    return undefined
  }
}

function readEntryDir(absDir: string, ctx: ReadContext): Entry | undefined {
  const core = readJsonShard(join(absDir, 'entry.json'), ctx)
  if (core === null || typeof core !== 'object' || Array.isArray(core)) return undefined
  const record = core as Record<string, unknown>
  if (typeof record.id !== 'string') return undefined
  const { transcript: _oldTranscript, commentSnapshots: _oldComments, presentation: _oldPresentation, ...rest } = record
  const entry = { ...rest, commentSnapshots: [] as CommentSnapshot[] } as unknown as Entry
  const transcript = readJsonShard(join(absDir, 'transcript.json'), ctx)
  if (transcript !== null && typeof transcript === 'object') entry.transcript = transcript as TranscriptView
  const presentation = readJsonShard(join(absDir, 'presentation.json'), ctx)
  if (presentation !== null && typeof presentation === 'object') entry.presentation = presentation as EntryPresentation
  const commentsDir = join(absDir, 'comments')
  const index = readJsonShard(join(commentsDir, 'index.json'), ctx) as { ids?: unknown } | undefined
  let ids: string[]
  if (Array.isArray(index?.ids) && index!.ids.every((id) => typeof id === 'string')) {
    ids = index!.ids as string[]
  } else {
    ids = []
    for (const name of filesSync(commentsDir)) {
      if (!name.endsWith('.json') || name === 'index.json') continue
      const data = readJsonShard(join(commentsDir, name), ctx) as { id?: unknown } | undefined
      if (data !== undefined && typeof data.id === 'string') ids.push(data.id)
    }
    ids = ids.sort()
  }
  for (const id of ids) {
    const snapshot = readJsonShard(join(commentsDir, commentFile(id)), ctx)
    if (snapshot !== null && typeof snapshot === 'object') entry.commentSnapshots.push(snapshot as CommentSnapshot)
  }
  return entry
}

export interface ReadShardedResult {
  raw: LibraryData
  layout: StorageLayout
  manifest: ManifestRecord
  warnings: string[]
}

/**
 * Synchronous reader for the v3 tree. It recovers committed transactions
 * first, and preserves damaged files beside their originals while continuing
 * with the other sources.
 */
export function readShardedSync(dataDir: string, now: string): ReadShardedResult {
  recoverPendingTransactionsSync(dataDir)
  const manifest = readManifestSync(dataDir)
  if (manifest === undefined) throw new Error('缺少 manifest.json，不能读取分片资料库。')
  if (manifest.schemaVersion < 3 || manifest.schemaVersion > LIBRARY_SCHEMA_VERSION) {
    throw new Error(`不支持的分片资料库版本：${manifest.schemaVersion}`)
  }
  const ctx: ReadContext = { now, warnings: [] }
  const layout = emptyStorageLayout()
  const creators: Creator[] = []
  const entries: Entry[] = []
  const sourcesRoot = join(dataDir, 'sources')
  for (const platformDir of dirsSync(sourcesRoot)) {
    const platformAbs = join(sourcesRoot, platformDir)
    const creatorsAbs = join(platformAbs, 'creators')
    for (const creatorDir of dirsSync(creatorsAbs)) {
      const creatorAbs = join(creatorsAbs, creatorDir)
      const creator = readJsonShard(join(creatorAbs, 'creator.json'), ctx)
      if (creator === null || typeof creator !== 'object' || Array.isArray(creator)) continue
      const record = creator as Creator
      if (typeof record.id !== 'string') continue
      creators.push(record)
      layout.creatorDirs[record.id] = { platform: platformDir, dir: creatorDir }
      const entriesAbs = join(creatorAbs, 'entries')
      for (const entryDir of dirsSync(entriesAbs)) {
        const abs = join(entriesAbs, entryDir)
        const entry = readEntryDir(abs, ctx)
        if (entry === undefined) continue
        entries.push(entry)
        layout.entryDirs[entry.id] = `sources/${platformDir}/creators/${creatorDir}/entries/${entryDir}`
      }
    }
    const unresolvedAbs = join(platformAbs, 'unresolved', 'entries')
    for (const entryDir of dirsSync(unresolvedAbs)) {
      const abs = join(unresolvedAbs, entryDir)
      const entry = readEntryDir(abs, ctx)
      if (entry === undefined) continue
      entries.push(entry)
      layout.entryDirs[entry.id] = `sources/${platformDir}/unresolved/entries/${entryDir}`
    }
  }

  const categoriesShard = readJsonShard(join(dataDir, 'catalogs', 'categories.json'), ctx) as { categories?: unknown } | undefined
  const tagsShard = readJsonShard(join(dataDir, 'catalogs', 'tags.json'), ctx) as { tags?: unknown } | undefined
  const linksShard = readJsonShard(join(dataDir, 'catalogs', 'conversation-links.json'), ctx) as { conversations?: unknown } | undefined
  const directoriesShard = readJsonShard(join(dataDir, 'catalogs', 'conversation-directories.json'), ctx) as {
    directories?: unknown
  } | undefined
  const preparationsShard = readJsonShard(join(dataDir, 'catalogs', 'conversation-preparations.json'), ctx) as {
    preparations?: unknown
  } | undefined
  const importsShard = readJsonShard(join(dataDir, 'catalogs', 'imports.json'), ctx) as { completedImports?: unknown } | undefined
  const vocabularyShard = readJsonShard(join(dataDir, 'catalogs', 'asr-vocabulary.json'), ctx) as { terms?: unknown } | undefined
  const metaShard = readJsonShard(join(dataDir, 'catalogs', 'meta.json'), ctx) as
    | { createdAt?: unknown; warnings?: unknown; migrationReport?: unknown }
    | undefined
  const settingsShard = readJsonShard(join(dataDir, 'settings.json'), ctx) as
    | { settings?: unknown; maintenance?: unknown }
    | undefined
  const tasks: TaskRecord[] = []
  const tasksAbs = join(dataDir, 'tasks')
  for (const name of filesSync(tasksAbs)) {
    if (!name.endsWith('.json')) continue
    const parsed = readJsonShard(join(tasksAbs, name), ctx) as ({ task?: unknown } & Record<string, unknown>) | undefined
    const task = parsed !== undefined && typeof parsed.task === 'object' && parsed.task !== null
      ? (parsed.task as TaskRecord)
      : (parsed as unknown as TaskRecord | undefined)
    if (task !== undefined && typeof task.id === 'string') {
      tasks.push(task)
      layout.taskFiles[task.id] = `tasks/${name}`
    }
  }

  const createdAt = typeof metaShard?.createdAt === 'string' ? metaShard.createdAt : manifest.updatedAt
  const raw = {
    // Keep the manifest's on-disk schema version so the store can tell which
    // migrations still apply before normalizeLoaded upgrades the snapshot.
    schemaVersion: manifest.schemaVersion,
    revision: manifest.revision,
    createdAt,
    updatedAt: manifest.updatedAt,
    entries,
    creators,
    categories: Array.isArray(categoriesShard?.categories) ? categoriesShard!.categories : [],
    tags: Array.isArray(tagsShard?.tags) ? tagsShard!.tags : [],
    tasks,
    conversations: Array.isArray(linksShard?.conversations) ? linksShard!.conversations : [],
    conversationDirectories: Array.isArray(directoriesShard?.directories) ? directoriesShard!.directories : [],
    conversationPreparations: Array.isArray(preparationsShard?.preparations) ? preparationsShard!.preparations : [],
    settings: settingsShard?.settings !== null && typeof settingsShard?.settings === 'object' ? settingsShard!.settings : {},
    maintenance: settingsShard?.maintenance !== null && typeof settingsShard?.maintenance === 'object'
      ? settingsShard!.maintenance
      : { leftoverCount: 0 },
    completedImports: Array.isArray(importsShard?.completedImports) ? importsShard!.completedImports : [],
    asrVocabulary: Array.isArray(vocabularyShard?.terms) ? vocabularyShard!.terms : [],
    warnings: [
      ...(Array.isArray(metaShard?.warnings) ? (metaShard!.warnings as string[]) : []),
      ...ctx.warnings,
    ],
    ...(metaShard?.migrationReport !== undefined ? { migrationReport: metaShard.migrationReport } : {}),
  } as unknown as LibraryData
  return { raw, layout, manifest, warnings: ctx.warnings }
}

/** Move a post-downgrade legacy file aside without ever treating it as truth. */
export function quarantineLegacyFileSync(dataDir: string, now: string): string | undefined {
  const legacy = join(dataDir, LEGACY_LIBRARY_FILE)
  if (!existsSync(legacy)) return undefined
  const backups = join(dataDir, 'backups')
  mkdirSync(backups, { recursive: true })
  const stamp = now.replace(/[:.]/g, '-')
  let target = join(backups, `library.stale-downgrade-${stamp}-${randomUUID().slice(0, 6)}.json`)
  let n = 2
  while (existsSync(target)) target = join(backups, `library.stale-downgrade-${stamp}-${n++}.json`)
  renameSync(legacy, target)
  return target
}

export function legacyLibraryPath(dataDir: string): string {
  return join(dataDir, LEGACY_LIBRARY_FILE)
}

export function toFsPathForTest(dataDir: string, relPath: string): string {
  return join(dataDir, ...relPath.split('/'))
}

// Keep the imported shard types visible to TypeScript consumers without
// changing the JSON contracts.
export type ShardValue =
  | Tag
  | ConversationLink
  | ConversationDirectoryRecord
  | ConversationPreparation
  | TaskRecord
  | Creator
  | Entry
