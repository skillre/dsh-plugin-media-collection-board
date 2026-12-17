import { afterEach, describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { importOne, makeTestEnv, waitFor, type TestEnv } from './helpers.js'
import { LibraryStore, emptyLibrary } from '../src/store.js'

const cleanups: (() => Promise<void>)[] = []
afterEach(async () => {
  while (cleanups.length > 0) await (cleanups.pop() as () => Promise<void>)()
})

async function env(): Promise<TestEnv> {
  const created = await makeTestEnv()
  cleanups.push(created.cleanup)
  return created
}

function walk(root: string, base = root): string[] {
  const out: string[] = []
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const abs = join(root, entry.name)
    if (entry.isDirectory()) out.push(...walk(abs, base))
    else out.push(relative(base, abs).split('\\').join('/'))
  }
  return out
}

function fileHash(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}

describe('sharded source storage', () => {
  it('writes one source tree per entry, keeps heavy parts out of entry.json, and never writes library.json', async () => {
    const e = await env()
    const { entryId } = await importOne(e)
    await waitFor(e)
    expect(existsSync(join(e.dataDir, 'library.json'))).toBe(false)
    const manifest = JSON.parse(readFileSync(join(e.dataDir, 'manifest.json'), 'utf8')) as {
      schemaVersion: number
      revision: number
    }
    expect(manifest.schemaVersion).toBe(4)
    expect(manifest.revision).toBeGreaterThan(0)
    const files = walk(e.dataDir)
    const entryFiles = files.filter((item) => item.endsWith('/entry.json'))
    expect(entryFiles).toHaveLength(1)
    expect(entryFiles[0]).toMatch(/^sources\/douyin\/creators\/.+\/entries\/.+\/entry\.json$/)
    const dir = join(e.dataDir, entryFiles[0]!.slice(0, -'/entry.json'.length))
    const rawEntry = JSON.parse(readFileSync(join(dir, 'entry.json'), 'utf8')) as Record<string, unknown>
    expect(rawEntry.id).toBe(entryId)
    expect(rawEntry.transcript).toBeUndefined()
    expect(rawEntry.commentSnapshots).toBeUndefined()
    expect(existsSync(join(dir, 'transcript.json'))).toBe(true)
    expect(files.some((item) => item.startsWith('catalogs/'))).toBe(true)
    expect(files.some((item) => item.startsWith('tasks/'))).toBe(true)
  })

  it('rewrites only the changed shard when a note changes; transcript and comment snapshots stay untouched', async () => {
    const e = await env()
    const { entryId } = await importOne(e, undefined, '旧笔记')
    await waitFor(e)
    const files = walk(e.dataDir)
    const entryRel = files.find((item) => item.endsWith('/entry.json'))!
    const dir = join(e.dataDir, entryRel.slice(0, -'/entry.json'.length))
    const beforeEntry = statSync(join(dir, 'entry.json'))
    const beforeTranscript = statSync(join(dir, 'transcript.json'))
    const commentFiles = files.filter((item) => item.startsWith(relative(e.dataDir, dir).split('\\').join('/') + '/comments/'))
    const beforeComments = commentFiles.map((item) => [item, statSync(join(e.dataDir, item))] as const)
    const settingsBefore = fileHash(join(e.dataDir, 'settings.json'))

    await e.service.updateEntry({ id: entryId, patch: { note: '新笔记' } })

    const afterEntry = statSync(join(dir, 'entry.json'))
    expect(afterEntry.ino).not.toBe(beforeEntry.ino)
    expect(JSON.parse(readFileSync(join(dir, 'entry.json'), 'utf8')).note).toBe('新笔记')
    expect(statSync(join(dir, 'transcript.json')).ino).toBe(beforeTranscript.ino)
    expect(statSync(join(dir, 'transcript.json')).mtimeMs).toBe(beforeTranscript.mtimeMs)
    for (const [item, info] of beforeComments) {
      expect(statSync(join(e.dataDir, item)).ino).toBe(info.ino)
    }
    expect(fileHash(join(e.dataDir, 'settings.json'))).toBe(settingsBefore)
  })

  it('keeps a per-source boundary when there are entries from two platforms', async () => {
    const e = await env()
    const { entryId } = await importOne(e)
    await waitFor(e)
    await e.store.mutate((draft) => {
      const original = draft.entries.find((entry) => entry.id === entryId)!
      draft.entries.push({
        ...structuredClone(original),
        id: 'e-bilibili',
        platform: 'bilibili',
        creatorId: undefined,
        url: 'https://www.bilibili.com/video/BV1test',
        canonicalKey: 'video:bilibili:BV1test',
        title: '另一平台',
      })
    })
    const files = walk(e.dataDir)
    expect(files.some((item) => item.startsWith('sources/douyin/creators/'))).toBe(true)
    expect(files.some((item) => item.startsWith('sources/bilibili/unresolved/entries/'))).toBe(true)
  })

  it('migrates a schema-v2 library.json into v3 shards with a backup, preserving all counts', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'mcb-v3-migration-'))
    cleanups.push(async () => {
      await rm(dir, { recursive: true, force: true })
    })
    const legacy = emptyLibrary('2026-12-14T13:00:00.000Z')
    const old = { ...legacy, schemaVersion: 2 }
    delete (old as { conversationDirectories?: unknown }).conversationDirectories
    delete (old as { conversationPreparations?: unknown }).conversationPreparations
    old.settings.conversationWorkspace = { root: '/tmp/root', boundAt: '2026-12-14T13:00:00.000Z' }
    await writeFile(join(dir, 'library.json'), JSON.stringify(old, null, 2), 'utf8')
    const store = await LibraryStore.open({ dataDir: dir, now: () => '2026-12-15T00:00:00.000Z' })
    expect(store.snapshot().schemaVersion).toBe(4)
    expect(store.snapshot().settings.conversationWorkspace?.root).toBe('/tmp/root')
    expect(existsSync(join(dir, 'manifest.json'))).toBe(true)
    expect(existsSync(join(dir, 'library.json'))).toBe(false)
    expect(existsSync(join(dir, 'catalogs', 'conversation-directories.json'))).toBe(true)
    const backups = readdirSync(join(dir, 'backups'))
    expect(backups.some((name) => name.startsWith('library.pre-v3-'))).toBe(true)
    await store.close()
  })

  it('starts a legacy migration in the background for openSync while keeping the old snapshot readable', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'mcb-v3-sync-'))
    cleanups.push(async () => {
      await rm(dir, { recursive: true, force: true })
    })
    await writeFile(join(dir, 'library.json'), JSON.stringify({ ...emptyLibrary('2026-12-14T13:00:00.000Z'), schemaVersion: 2 }), 'utf8')
    const store = LibraryStore.openSync({ dataDir: dir, durable: false })
    expect(store.storageState).toBe('migrating')
    expect(store.snapshot().schemaVersion).toBe(4)
    await store.ready()
    expect(store.storageState).toBe('ready')
    expect(existsSync(join(dir, 'manifest.json'))).toBe(true)
    expect(existsSync(join(dir, 'library.json'))).toBe(false)
    await store.close()
  })

  it('replays a committed-but-unapplied journal and discards an uncommitted one', async () => {
    const e = await env()
    const { entryId } = await importOne(e, undefined, 'before')
    await waitFor(e)
    const files = walk(e.dataDir)
    const entryRel = files.find((item) => item.endsWith('/entry.json'))!
    const entryAbs = join(e.dataDir, entryRel)
    const manifestAbs = join(e.dataDir, 'manifest.json')
    const originalManifest = readFileSync(manifestAbs, 'utf8')
    const manifest = JSON.parse(originalManifest) as { revision: number; updatedAt: string; schemaVersion: number }
    const before = JSON.parse(readFileSync(entryAbs, 'utf8')) as { note: string; id: string }
    expect(before.id).toBe(entryId)

    function stageJournal(txId: string, committed: boolean): void {
      const next = structuredClone(before) as Record<string, unknown>
      next.note = committed ? 'recovered-note' : 'uncommitted-note'
      const content = `${JSON.stringify(next, null, 2)}\n`
      const journalDir = join(e.dataDir, 'journal', txId)
      mkdirSync(join(journalDir, 'new'), { recursive: true })
      writeFileSync(join(journalDir, 'new', '0.json'), content, 'utf8')
      const plan = {
        txId,
        revision: manifest.revision + 1,
        updatedAt: manifest.updatedAt,
        writes: [{ path: entryRel, stage: 'new/0.json', sha256: createHash('sha256').update(content).digest('hex') }],
        deletes: [],
        deleteDirs: [],
      }
      writeFileSync(join(journalDir, 'plan.json'), JSON.stringify(plan, null, 2), 'utf8')
      if (committed) {
        writeFileSync(
          manifestAbs,
          JSON.stringify({ ...manifest, revision: manifest.revision + 1, committedTx: txId }, null, 2),
          'utf8',
        )
      }
    }

    await e.store.close()
    stageJournal('tx-committed-test', true)
    const reopened = await LibraryStore.open({ dataDir: e.dataDir, durable: false })
    expect(reopened.snapshot().entries[0]!.note).toBe('recovered-note')
    expect(existsSync(join(e.dataDir, 'journal', 'tx-committed-test'))).toBe(false)
    await reopened.close()

    // Reset to the old state, then stage a journal whose manifest was not
    // committed: it must be discarded without changing the entry.
    const entryAfterRecovery = JSON.parse(readFileSync(entryAbs, 'utf8')) as { note: string; id: string }
    entryAfterRecovery.note = 'before-uncommitted'
    writeFileSync(entryAbs, `${JSON.stringify(entryAfterRecovery, null, 2)}\n`, 'utf8')
    writeFileSync(manifestAbs, originalManifest, 'utf8')
    stageJournal('tx-uncommitted-test', false)
    const again = await LibraryStore.open({ dataDir: e.dataDir, durable: false })
    expect(again.snapshot().entries[0]!.note).toBe('before-uncommitted')
    expect(existsSync(join(e.dataDir, 'journal', 'tx-uncommitted-test'))).toBe(false)
    await again.close()
  })

  it('upgrades a schema-v3 shard with a single categoryId to schema 4 multi-category data', async () => {
    const e = await env()
    const { entryId } = await importOne(e)
    await waitFor(e)
    const category = await e.service.createCategory({ name: '商业观察' })
    await e.service.updateEntry({ id: entryId, patch: { categoryIds: [category.id] } })
    await e.store.close()

    // Rewrite the on-disk v4 shape back to what 0.5.x wrote (schema 3).
    const files = walk(e.dataDir)
    const entryRel = files.find((item) => item.endsWith('/entry.json'))!
    const entryAbs = join(e.dataDir, entryRel)
    const legacyEntry = JSON.parse(readFileSync(entryAbs, 'utf8')) as Record<string, unknown>
    legacyEntry.categoryId = (legacyEntry.categoryIds as string[])[0]
    delete legacyEntry.categoryIds
    writeFileSync(entryAbs, JSON.stringify(legacyEntry, null, 2), 'utf8')
    const manifestAbs = join(e.dataDir, 'manifest.json')
    const oldManifest = JSON.parse(readFileSync(manifestAbs, 'utf8')) as Record<string, unknown>
    oldManifest.schemaVersion = 3
    writeFileSync(manifestAbs, JSON.stringify(oldManifest, null, 2), 'utf8')

    const reopened = await LibraryStore.open({ dataDir: e.dataDir, durable: false })
    try {
      const snapshot = reopened.snapshot()
      expect(snapshot.schemaVersion).toBe(4)
      const entry = snapshot.entries.find((item) => item.id === entryId)!
      expect(entry.categoryIds).toEqual([category.id])
      expect((entry as unknown as Record<string, unknown>).categoryId).toBeUndefined()
      const manifest = JSON.parse(readFileSync(manifestAbs, 'utf8')) as { schemaVersion: number }
      expect(manifest.schemaVersion).toBe(4)
      const rewritten = JSON.parse(readFileSync(entryAbs, 'utf8')) as Record<string, unknown>
      expect(rewritten.categoryIds).toEqual([category.id])
      expect(rewritten.categoryId).toBeUndefined()
    } finally {
      await reopened.close()
    }
  })

  it('ignores a post-downgrade library.json when a v3 manifest exists', async () => {
    const e = await env()
    const { entryId } = await importOne(e, undefined, 'v3-note')
    await waitFor(e)
    await e.store.close()
    writeFileSync(join(e.dataDir, 'library.json'), JSON.stringify({ schemaVersion: 2, entries: [], settings: {} }), 'utf8')
    const reopened = await LibraryStore.open({ dataDir: e.dataDir, durable: false })
    expect(reopened.snapshot().entries.find((entry) => entry.id === entryId)?.note).toBe('v3-note')
    expect(existsSync(join(e.dataDir, 'library.json'))).toBe(false)
    const backups = readdirSync(join(e.dataDir, 'backups'))
    expect(backups.some((name) => name.startsWith('library.stale-downgrade-'))).toBe(true)
    await reopened.close()
  })
})
