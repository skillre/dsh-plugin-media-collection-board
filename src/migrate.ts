/**
 * Pure v1 → v2 library migration.
 *
 * v1 stored creator-scoped `themes`. v2 stores library-global `categories`,
 * plus hashtag tags extracted from the untouched original captions. The
 * migration is deliberately conservative:
 *   - every old theme keeps its own category (same name is disambiguated with
 *     the old creator name; merging is an explicit user action later);
 *   - every old unclassified entry becomes a manual unclassified decision
 *     (v1 lost the distinction between "never decided" and "moved back");
 *   - old pending suggestions are downgraded to stale because their candidate
 *     namespace changed from one creator's themes to all global categories.
 */

import { createHash } from 'node:crypto'
import type {
  Category,
  CategorySuggestion,
  Entry,
  EntryTagBinding,
  MigrationCategoryMember,
  MigrationDuplicateGroup,
  MigrationReport,
  RemovedTag,
  Tag,
} from './types.js'
import { normalizeCategoryName } from './link.js'
import { extractHashtags } from './tags.js'
import { titleFingerprint } from './presentation.js'
import type { LibraryData } from './store.js'

const MAX_CATEGORY_NAME = 24

interface LegacyCategory {
  id: string
  creatorId: string
  name: string
  order: number
  createdAt?: string
  updatedAt?: string
}

function arrayOf<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : []
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

function unicodeLength(value: string): number {
  return Array.from(value).length
}

function fitCategoryName(base: string, suffix: string, used: Set<string>): string {
  const safeBase = normalizeCategoryName(base) || '未命名分类'
  const digits = '·0123456789'
  for (let n = 1; n < 1000; n += 1) {
    const tail = n === 1 ? suffix : `${suffix}${n}`
    const tailLength = unicodeLength(tail)
    const allowed = Math.max(1, MAX_CATEGORY_NAME - tailLength)
    const baseChars = Array.from(safeBase)
    let head = baseChars.slice(0, allowed).join('')
    if (baseChars.length > allowed) {
      head = `${baseChars.slice(0, Math.max(1, allowed - 1)).join('')}…`
    }
    let candidate = `${head}${tail}`
    if (unicodeLength(candidate) > MAX_CATEGORY_NAME) {
      candidate = Array.from(candidate).slice(0, MAX_CATEGORY_NAME).join('')
    }
    if (!used.has(candidate.toLowerCase())) {
      used.add(candidate.toLowerCase())
      return candidate
    }
  }
  const fallback = `${safeBase.slice(0, 8)}-${Date.now()}`
  used.add(fallback.toLowerCase())
  return fallback
}

function normalizeV1EntrySuggestion(
  raw: unknown,
  categoryNameById: Map<string, string>,
): CategorySuggestion | undefined {
  const s = asRecord(raw)
  if (Object.keys(s).length === 0) return undefined
  const status = s.status
  const candidateRaw = asRecord(s.candidate)
  const suggestion = { ...s } as unknown as CategorySuggestion
  if (candidateRaw.kind === 'existing') {
    const oldId = typeof candidateRaw.themeId === 'string'
      ? candidateRaw.themeId
      : typeof candidateRaw.categoryId === 'string'
        ? candidateRaw.categoryId
        : undefined
    const oldName = typeof candidateRaw.themeName === 'string'
      ? candidateRaw.themeName
      : typeof candidateRaw.categoryName === 'string'
        ? candidateRaw.categoryName
        : undefined
    if (oldId !== undefined) {
      suggestion.candidate = {
        kind: 'existing',
        categoryId: oldId,
        categoryName: categoryNameById.get(oldId) ?? oldName,
      }
    } else if (oldName !== undefined) {
      const wanted = oldName.toLowerCase()
      const found = [...categoryNameById.entries()].find(([, name]) => name.toLowerCase() === wanted)
      suggestion.candidate = found
        ? { kind: 'existing', categoryId: found[0], categoryName: found[1] }
        : { kind: 'none' }
    }
  }
  if (status === 'generating' || status === 'ready') {
    suggestion.status = 'stale'
  }
  return suggestion
}

function migrateLegacyScope(raw: unknown): unknown {
  const scope = asRecord(raw)
  if (scope.kind === 'theme') {
    return {
      kind: 'category',
      ...(typeof scope.themeId === 'string' ? { categoryId: scope.themeId } : {}),
    }
  }
  if (scope.kind === 'unsorted') return { kind: 'uncategorized' }
  if (scope.kind === 'collection') {
    return { ...scope, scope: migrateLegacyScope(scope.scope) }
  }
  return scope
}

function deterministicTagId(key: string): string {
  return `tag_${createHash('sha1').update(key).digest('hex').slice(0, 12)}`
}

/**
 * Migrate a parsed schemaVersion=1 document to an in-memory v2 document.
 * The caller decides how to persist it / whether to leave a backup.
 */
export function migrateV1ToV2(raw: Record<string, unknown>, now: string): LibraryData {
  const creators = arrayOf<Record<string, unknown>>(raw.creators)
  const source = structuredClone(raw)
  delete source.themes
  source.schemaVersion = 2
  source.updatedAt = now
  const legacyCategories = arrayOf<LegacyCategory>(raw.themes)
  const legacyEntries = arrayOf<Record<string, unknown>>(raw.entries)
  const creatorName = new Map<string, string>()
  for (const creator of creators) {
    if (typeof creator.id === 'string' && typeof creator.name === 'string') creatorName.set(creator.id, creator.name)
  }
  const sourceEntries = legacyEntries.map((e) => asRecord(e))
  const countByOldId = new Map<string, number>()
  for (const entry of sourceEntries) {
    const oldId = typeof entry.themeId === 'string' ? entry.themeId : undefined
    if (oldId !== undefined) countByOldId.set(oldId, (countByOldId.get(oldId) ?? 0) + 1)
  }

  const byName = new Map<string, LegacyCategory[]>()
  for (const category of legacyCategories) {
    const base = normalizeCategoryName(category.name) || '未命名分类'
    const key = base.toLowerCase()
    const list = byName.get(key) ?? []
    list.push({ ...category, name: base })
    byName.set(key, list)
  }
  const used = new Set<string>()
  const nameByOldId = new Map<string, string>()
  for (const [key, members] of [...byName.entries()].sort(([a], [b]) => a.localeCompare(b, 'zh'))) {
    if (members.length === 1) {
      const member = members[0] as LegacyCategory
      let name = normalizeCategoryName(member.name) || '未命名分类'
      if (used.has(name.toLowerCase())) name = fitCategoryName(name, ' · 2', used)
      else used.add(name.toLowerCase())
      nameByOldId.set(member.id, name)
    } else {
      for (const member of members) {
        const creator = creatorName.get(member.creatorId) ?? '未知博主'
        nameByOldId.set(member.id, fitCategoryName(member.name, `（${creator}）`, used))
      }
    }
  }

  const migratedCategories: Category[] = legacyCategories
    .map((old) => ({
      id: old.id,
      name: nameByOldId.get(old.id) ?? normalizeCategoryName(old.name) ?? '未命名分类',
      order: 0,
      createdAt: old.createdAt ?? now,
      updatedAt: now,
    }))
    .sort((a, b) => {
      const byCount = (countByOldId.get(b.id) ?? 0) - (countByOldId.get(a.id) ?? 0)
      return byCount !== 0 ? byCount : a.name.localeCompare(b.name, 'zh')
    })
  migratedCategories.forEach((category, index) => {
    category.order = index
  })

  const tags: Tag[] = []
  const tagByKey = new Map<string, Tag>()
  let hashtagsExtracted = 0
  const newEntries: Entry[] = []
  for (const rawEntry of sourceEntries) {
    const html = rawEntry as Record<string, unknown>
    const oldThemeId = typeof html.themeId === 'string' ? html.themeId : null
    const oldSource = html.themeSource
    const entry = { ...html } as unknown as Record<string, unknown>
    delete entry.themeId
    delete entry.themeSource
    entry.categoryIds = oldThemeId === null ? [] : [oldThemeId]
    // v1 lost whether a null theme came from a manual "move back" or from
    // never deciding. Keep it a manual decision so suggestions do not pop up
    // on a migrated library; new imports use 'uncategorized'.
    entry.categorySource = oldThemeId === null ? 'manual' : oldSource === 'adopted' ? 'adopted' : 'manual'
    const bindings: EntryTagBinding[] = []
    const seenKeys = new Set<string>()
    for (const hashtag of extractHashtags(typeof entry.title === 'string' ? entry.title : undefined)) {
      if (seenKeys.has(hashtag.key)) continue
      seenKeys.add(hashtag.key)
      let tag = tagByKey.get(hashtag.key)
      if (tag === undefined) {
        tag = {
          id: deterministicTagId(hashtag.key),
          name: hashtag.name,
          key: hashtag.key,
          createdAt: now,
          updatedAt: now,
        }
        tagByKey.set(hashtag.key, tag)
        tags.push(tag)
      }
      bindings.push({
        tagId: tag.id,
        origins: [
          {
            kind: 'caption',
            rawText: hashtag.raw,
            contentFingerprint: titleFingerprint(typeof entry.title === 'string' ? entry.title : undefined),
            generatedAt: now,
          },
        ],
        firstAddedAt: now,
        updatedAt: now,
      })
      hashtagsExtracted += 1
    }
    entry.tags = bindings
    entry.removedTags = [] as RemovedTag[]
    entry.suggestion = normalizeV1EntrySuggestion(entry.suggestion, nameByOldId)
    newEntries.push(entry as unknown as Entry)
  }
  source.entries = newEntries
  source.categories = migratedCategories
  source.tags = tags
  source.conversations = arrayOf<Record<string, unknown>>(source.conversations).map((link) => ({
    ...link,
    scope: migrateLegacyScope(link.scope),
  }))

  const duplicateGroups: MigrationDuplicateGroup[] = []
  for (const members of byName.values()) {
    if (members.length < 2) continue
    const groupMembers: MigrationCategoryMember[] = members.map((member) => ({
      categoryId: member.id,
      oldCategoryId: member.id,
      name: nameByOldId.get(member.id) ?? member.name,
      ...(creatorName.get(member.creatorId) !== undefined ? { creatorName: creatorName.get(member.creatorId) } : {}),
      entryCount: countByOldId.get(member.id) ?? 0,
    }))
    duplicateGroups.push({ baseName: normalizeCategoryName(members[0]?.name ?? '') || '未命名分类', members: groupMembers })
  }
  duplicateGroups.sort((a, b) => a.baseName.localeCompare(b.baseName, 'zh'))

  const report: MigrationReport = {
    fromVersion: 1,
    migratedAt: now,
    categoriesMigrated: migratedCategories.length,
    oldUncategorizedCount: sourceEntries.filter((e) => typeof e.themeId !== 'string').length,
    hashtagsExtracted,
    tagsCreated: tags.length,
    duplicateGroups,
  }
  source.migrationReport = report
  return source as unknown as LibraryData
}
