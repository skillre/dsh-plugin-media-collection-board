/**
 * Conversation-directory planning and guarded filesystem materialization.
 *
 * A ConversationScope is mapped to a *logical directory node* using only
 * stable IDs and the current display labels. The Host is the only caller that
 * turns this into an absolute path; client input never supplies path segments.
 */

import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import { access, lstat, mkdir, realpath, stat } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve } from 'node:path'
import type { CollectionScope, ConversationScope, Creator, Entry, Category } from './types.js'

export const CONVERSATION_NAMESPACE = '收藏看板'

export class WorkdirError extends Error {
  constructor(
    readonly code: 'invalid-request' | 'not-found' | 'conflict' | 'unsupported',
    message: string,
  ) {
    super(message)
    this.name = 'WorkdirError'
  }
}

export interface ConversationDirectoryData {
  entries: readonly Entry[]
  creators: readonly Creator[]
  categories: readonly Category[]
}

export interface ResolvedConversationNode {
  nodeKey: string
  /** POSIX-style path below the bound root; always starts with 收藏看板. */
  relativePath: string
  /** Human label used by destination previews. */
  label: string
  /** Friendly title for a DSH workspace. */
  workspaceTitle: string
}

export interface ConversationWorkspaceRegistry {
  create(path: string, title?: string): Promise<{ id: string; path: string; title?: string }>
  resolveByPath(path: string): Promise<{ id: string; path: string; title?: string } | undefined>
}

function shortId(id: string): string {
  return createHash('sha256').update(id).digest('hex').slice(0, 10)
}

function codePointLength(value: string): number {
  return Array.from(value).length
}

function truncateCodePoints(value: string, max: number): string {
  const chars = Array.from(value)
  return chars.length <= max ? value : chars.slice(0, max).join('')
}

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i

export function safePathLabel(label: string | undefined, fallback = '未命名'): string {
  let value = (label ?? '').normalize('NFKC').trim()
  value = value.replace(/[<>:"/\\|?*\u0000-\u001f\u007f]+/g, '-')
  value = value.replace(/\s+/g, ' ').replace(/^\.+/, '').replace(/[. ]+$/g, '')
  value = truncateCodePoints(value, 40).trim()
  if (value === '' || value === '.' || value === '..') value = fallback
  if (WINDOWS_RESERVED.test(value)) value = `_${value}`
  return value
}

/** Stable, readable and collision-resistant directory segment for a named entity. */
export function directorySegment(label: string | undefined, id: string, fallback = '未命名'): string {
  const base = safePathLabel(label, fallback)
  return `${base}--${shortId(id)}`
}

export function platformPathKey(platform: string): string {
  const cleaned = (platform ?? '')
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-+/g, '-')
  // A platform is normally douyin/bilibili/…; unknown identifiers still get a
  // stable, non-empty, filesystem-safe bucket.
  const ascii = truncateCodePoints(cleaned, 32)
  return ascii !== '' ? ascii : `platform-${shortId(platform ?? '')}`
}

function scopeError(message: string, code: 'invalid-request' | 'not-found' = 'invalid-request'): never {
  throw new WorkdirError(code, message)
}

function collectionScope(data: ConversationDirectoryData, scope: CollectionScope): ResolvedConversationNode {
  if (scope === null || typeof scope !== 'object') scopeError('缺少收藏范围。')
  const platformForDisplay = (platform: string): string => {
    if (platform === 'douyin') return '抖音'
    if (platform === 'bilibili') return '哔哩哔哩'
    if (platform === 'xiaohongshu') return '小红书'
    if (platform === 'kuaishou') return '快手'
    return platform
  }
  const fromSegments = (segments: string[], label: string, nodeKey: string): ResolvedConversationNode => ({
    nodeKey,
    relativePath: [CONVERSATION_NAMESPACE, ...segments].join('/'),
    label,
    workspaceTitle: `收藏 · ${label}`,
  })

  switch (scope.kind) {
    case 'all':
      return fromSegments([], '全部收藏', 'all')
    case 'uncategorized':
      return fromSegments(['分类', '未归类'], '分类 / 未归类', 'uncategorized')
    case 'channel': {
      const platform = typeof scope.platform === 'string' ? scope.platform.trim() : ''
      if (platform === '') scopeError('缺少渠道标识。')
      const key = platformPathKey(platform)
      return fromSegments(['来源', key], platformForDisplay(platform), `channel:${key}`)
    }
    case 'creator': {
      const creator = scope.creatorId === undefined ? undefined : data.creators.find((item) => item.id === scope.creatorId)
      if (creator === undefined) scopeError('所选博主已不存在。', 'not-found')
      const platform = platformPathKey(creator.platform)
      const dir = directorySegment(creator.name, creator.id, '博主')
      return fromSegments(
        ['来源', platform, dir],
        `${platformForDisplay(creator.platform)} / ${creator.name}`,
        `creator:${platform}:${creator.id}`,
      )
    }
    case 'category': {
      const category = scope.categoryId === undefined ? undefined : data.categories.find((item) => item.id === scope.categoryId)
      if (category === undefined) scopeError('所选分类已不存在。', 'not-found')
      const dir = directorySegment(category.name, category.id, '分类')
      return fromSegments(['分类', dir], `分类 / ${category.name}`, `category:${category.id}`)
    }
    case 'tag': {
      // Tags are a view over another directory node, never a folder level of
      // their own. A nested tag range also collapses to its non-tag base.
      const base = scope.range
      const target: CollectionScope =
        base !== undefined && base !== null && typeof base === 'object' && base.kind !== 'tag'
          ? base
          : { kind: 'all' }
      return collectionScope(data, target)
    }
    default:
      scopeError('无法识别的收藏范围。')
  }
}

/**
 * Resolve one local ConversationScope into its logical directory node. This is
 * pure and never touches the filesystem.
 */
export function resolveConversationNode(data: ConversationDirectoryData, scope: ConversationScope): ResolvedConversationNode {
  if (scope === null || typeof scope !== 'object') scopeError('缺少会话范围。')
  if (scope.kind === 'collection') return collectionScope(data, scope.scope)
  if (scope.kind !== 'entry') scopeError('无法识别的会话范围。')

  const entry = data.entries.find((item) => item.id === scope.entryId)
  if (entry === undefined) scopeError('原收藏已删除，资料不再可用。', 'not-found')
  const creator =
    entry.creatorId === undefined ? undefined : data.creators.find((item) => item.id === entry.creatorId)
  // Directories stay a single branch; an entry with several categories uses
  // its first assigned category as the primary folder.
  const primaryCategoryId = entry.categoryIds?.[0]
  const category =
    primaryCategoryId === undefined
      ? undefined
      : data.categories.find((item) => item.id === primaryCategoryId)
  const platformDisplay =
    entry.platform === 'douyin'
      ? '抖音'
      : entry.platform === 'bilibili'
        ? '哔哩哔哩'
        : entry.platform === 'xiaohongshu'
          ? '小红书'
          : entry.platform === 'kuaishou'
            ? '快手'
            : entry.platform
  const platformKey = platformPathKey(entry.platform)
  const creatorKey = creator?.id ?? 'unresolved'
  const categoryKey = category?.id ?? 'uncategorized'
  const creatorDisplay = creator?.name ?? '未识别博主'
  const categoryDisplay = category?.name ?? '未归类'
  const creatorDir = creator === undefined ? '未识别博主' : directorySegment(creator.name, creator.id, '博主')
  const categoryDir = category === undefined ? '未归类' : directorySegment(category.name, category.id, '分类')
  const relativePath = [
    CONVERSATION_NAMESPACE,
    '来源',
    platformKey,
    creatorDir,
    categoryDir,
  ].join('/')
  return {
    nodeKey: `entry-scope:${platformKey}:${creatorKey}:${categoryKey}`,
    relativePath,
    label: `${platformDisplay} / ${creatorDisplay} / ${categoryDisplay}`,
    workspaceTitle: `收藏 · ${platformDisplay} / ${creatorDisplay} / ${categoryDisplay}`,
  }
}

export function absoluteConversationDirectory(root: string, relativePath: string): string {
  const parts = relativePath.split('/')
  if (parts.length === 0 || parts[0] !== CONVERSATION_NAMESPACE) {
    throw new WorkdirError('invalid-request', '会话目录不在收藏看板命名空间内。')
  }
  return join(root, ...parts)
}

function assertSafeSegments(relativePath: string): string[] {
  if (typeof relativePath !== 'string' || relativePath === '') {
    throw new WorkdirError('invalid-request', '会话目录无效。')
  }
  const parts = relativePath.split('/')
  for (const part of parts) {
    if (part === '' || part === '.' || part === '..' || part.includes('\\') || part.includes('\0')) {
      throw new WorkdirError('invalid-request', '会话目录包含非法路径段。')
    }
  }
  if (parts[0] !== CONVERSATION_NAMESPACE) {
    throw new WorkdirError('invalid-request', '会话目录不在收藏看板命名空间内。')
  }
  return parts
}

/**
 * Canonicalize and validate a user-picked root. This is the only place that
 * accepts a user-supplied filesystem path.
 */
export async function validateConversationWorkspaceRoot(input: string, dataDir: string): Promise<string> {
  const raw = typeof input === 'string' ? input.trim() : ''
  if (raw === '') throw new WorkdirError('invalid-request', '请填写对话工作目录。')
  if (!isAbsolute(raw)) throw new WorkdirError('invalid-request', '对话工作目录必须是绝对路径。')
  let canonical: string
  try {
    canonical = await realpath(raw)
    if (!(await stat(canonical)).isDirectory()) throw new Error('not a directory')
  } catch {
    throw new WorkdirError('invalid-request', '所选对话工作目录不存在或不是文件夹。')
  }
  let canonicalDataDir = resolve(dataDir)
  try {
    canonicalDataDir = await realpath(dataDir)
  } catch {
    // dataDir may not exist yet in isolated tests; resolve() is still a safe comparison.
  }
  const rel = relative(canonicalDataDir, canonical)
  if (rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))) {
    throw new WorkdirError('invalid-request', '对话工作目录不能是插件资料库目录或它的子目录。')
  }
  try {
    await access(canonical, constants.W_OK)
  } catch {
    throw new WorkdirError('invalid-request', '所选对话工作目录不可写。')
  }
  return canonical
}

function isWithin(parent: string, child: string): boolean {
  const rel = relative(parent, child)
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

/**
 * Materialize the missing parts of a previously allocated relative directory
 * below the canonical root. Existing non-directory entries and symlinks are
 * rejected; nothing is overwritten.
 */
export async function ensureConversationDirectory(root: string, relativePath: string): Promise<string> {
  const parts = assertSafeSegments(relativePath)
  let canonicalRoot: string
  try {
    canonicalRoot = await realpath(root)
    if (!(await stat(canonicalRoot)).isDirectory()) throw new Error('not a directory')
  } catch {
    throw new WorkdirError('not-found', '绑定的对话工作目录已不存在或不可访问，请在设置中重新选择。')
  }
  if (resolve(canonicalRoot) !== resolve(root)) {
    throw new WorkdirError('conflict', '绑定的对话工作目录已经不是登记时的目录，请在设置中重新绑定。')
  }
  let current = canonicalRoot
  for (const part of parts) {
    current = join(current, part)
    try {
      const info = await lstat(current)
      if (info.isSymbolicLink()) throw new WorkdirError('conflict', '对话目录中出现了符号链接，已停止创建。')
      if (!info.isDirectory()) throw new WorkdirError('conflict', '对话目录位置被文件占用，已停止创建。')
    } catch (error) {
      const code = (error as NodeJS.ErrnoException | undefined)?.code
      if (error instanceof WorkdirError) throw error
      if (code === 'ENOENT') {
        try {
          await mkdir(current)
        } catch (makeError) {
          const makeCode = (makeError as NodeJS.ErrnoException | undefined)?.code
          if (makeCode !== 'EEXIST') {
            throw new WorkdirError('conflict', `无法创建对话目录：${(makeError as Error).message}`)
          }
        }
        const created = await lstat(current)
        if (created.isSymbolicLink() || !created.isDirectory()) {
          throw new WorkdirError('conflict', '对话目录无法安全创建。')
        }
      } else {
        throw new WorkdirError('conflict', `无法访问对话目录：${(error as Error).message}`)
      }
    }
  }
  const real = await realpath(current)
  if (!isWithin(canonicalRoot, real)) {
    throw new WorkdirError('conflict', '对话目录越出了绑定目录，已停止创建。')
  }
  return current
}

/** Parse an untrusted runtime scope shape; invalid kinds are rejected by resolveConversationNode. */
export function coerceConversationScope(raw: unknown): ConversationScope {
  if (raw === null || typeof raw !== 'object') throw new WorkdirError('invalid-request', '缺少会话范围。')
  const obj = raw as Record<string, unknown>
  if (obj.kind === 'entry') {
    if (typeof obj.entryId !== 'string' || obj.entryId === '') throw new WorkdirError('invalid-request', '缺少收藏条目。')
    return { kind: 'entry', entryId: obj.entryId }
  }
  if (obj.kind === 'collection' && obj.scope !== null && typeof obj.scope === 'object') {
    return { kind: 'collection', scope: obj.scope as CollectionScope }
  }
  throw new WorkdirError('invalid-request', '无法识别的会话范围。')
}
