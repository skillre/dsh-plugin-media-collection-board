/**
 * Internalized, single-video Douyin resolver.
 *
 * This is a TypeScript re-implementation of the public-page chain that the
 * `douyin-video` skill script used to perform:
 *   register a ttwid cookie (non-fatal) → follow a short link if needed →
 *   fetch the mobile share page → parse `window._ROUTER_DATA` → read
 *   `loaderData[...].videoInfoRes.item_list[0]`.
 *
 * It is intentionally dependency-injected (`fetchImpl`) and performs no
 * retries; the task layer owns retry/backoff policy. Page structure is
 * unofficial and may change at any time — failures are normalized to
 * `parse-failed` so the UI can fall back to "save link only".
 */
import { IngestError, classifyHttpStatus, toIngestError } from './errors.js'
import { withTimeout } from './http.js'

export interface DouyinVideoInfo {
  videoId: string
  title: string
  authorName?: string
  coverUrl?: string
  durationSeconds?: number
  publishedAt?: string
  mediaUrl: string
}

export const DOUYIN_MOBILE_USER_AGENT =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) EdgiOS/121.0.2277.107 Version/17.0 Mobile/15E148 Safari/604.1'

export const DOUYIN_DESKTOP_USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

export const DOUYIN_ENDPOINTS = {
  ttwid: 'https://ttwid.bytedance.com/ttwid/union/register/',
  share: (videoId: string): string => `https://www.iesdouyin.com/share/video/${videoId}`,
} as const

const TTWID_BODY = {
  region: 'cn',
  aid: 1768,
  needFid: false,
  service: 'www.ixigua.com',
  migrate_info: { ticket: '', source: 'node' },
  cbUrlProtocol: 'https',
  union: true,
} as const

const PARSE_FAILED_MESSAGE = '抖音分享页结构可能变了，暂时无法解析这条链接。'
const PARSE_FAILED_HINT =
  '可以先用「仅保存链接」保留这条收藏，稍后到「设置 → 采集与转写」重新检测。'

function parseFailed(technical?: string): IngestError {
  return new IngestError(PARSE_FAILED_MESSAGE, {
    category: 'parse-failed',
    retryable: false,
    hint: PARSE_FAILED_HINT,
    nextAction: 'settings-collection',
    technical,
  })
}

function unrecognizedInput(): IngestError {
  return new IngestError('没有识别到有效的抖音单条视频链接。', {
    category: 'unrecognized',
    retryable: false,
    hint: '请粘贴完整的抖音视频链接或分享文案；博主主页链接当前暂不支持导入。',
    nextAction: 'add-content',
  })
}

// ---------------------------------------------------------------------------
// URL recognition
// ---------------------------------------------------------------------------

const URL_IN_TEXT = /https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+/gi
const TRAILING_URL_PUNCTUATION = /[)\]}>.,;:!?'"，。；：！？、）】》]+$/u

function trimUrlPunctuation(raw: string): string {
  return raw.replace(TRAILING_URL_PUNCTUATION, '')
}

/** Extract http(s) URLs from arbitrary share text. Also accepts a bare known host. */
function extractUrls(input: string): URL[] {
  const text = input.trim()
  if (!text) return []
  const urls: URL[] = []
  const matches = text.match(URL_IN_TEXT)
  if (matches) {
    for (const raw of matches) {
      try {
        const url = new URL(trimUrlPunctuation(raw))
        if (url.protocol === 'http:' || url.protocol === 'https:') urls.push(url)
      } catch {
        // ignore malformed URL fragments in pasted text
      }
    }
  }
  if (urls.length === 0) {
    const token = text.split(/\s+/)[0] ?? ''
    if (/^(?:[a-z0-9-]+\.)*(?:douyin|iesdouyin)\.com(?::\d+)?(?:\/|$)/i.test(token)) {
      try {
        urls.push(new URL(`https://${trimUrlPunctuation(token)}`))
      } catch {
        // ignore
      }
    }
  }
  return urls
}

function isDouyinHost(hostname: string): boolean {
  const host = hostname.toLowerCase()
  return (
    host === 'douyin.com' ||
    host.endsWith('.douyin.com') ||
    host === 'iesdouyin.com' ||
    host.endsWith('.iesdouyin.com')
  )
}

function isShortLinkHost(hostname: string): boolean {
  const host = hostname.toLowerCase()
  return host === 'v.douyin.com' || host === 'v.iesdouyin.com'
}

/**
 * Extract the numeric video id from a Douyin video/share URL.
 * A `v.douyin.com/<code>` short link is never treated as a numeric id, even
 * if its path happens to look numeric.
 */
export function videoIdFromDouyinUrl(url: string): string | undefined {
  for (const parsed of extractUrls(url)) {
    if (!isDouyinHost(parsed.hostname)) continue
    if (isShortLinkHost(parsed.hostname)) continue
    const match = /^\/(?:share\/)?video\/(\d+)(?:\/|$)/.exec(parsed.pathname)
    if (match && match[1]) return match[1]
  }
  return undefined
}

/**
 * Extract the creator's `sec_uid` from a Douyin creator homepage URL,
 * including the `iesdouyin.com/share/user/<sec_uid>` page that a
 * "view more works" short link redirects to.
 */
export function creatorIdFromDouyinUrl(url: string): string | undefined {
  for (const parsed of extractUrls(url)) {
    if (!isDouyinHost(parsed.hostname)) continue
    const match = /^\/(?:share\/)?user\/([^/?#]+)/.exec(parsed.pathname)
    if (match !== null && match[1] !== undefined && match[1] !== '') {
      try {
        return decodeURIComponent(match[1])
      } catch {
        return match[1]
      }
    }
  }
  return undefined
}

/**
 * A Douyin short link can point at a creator homepage ("查看TA的更多作品")
 * instead of a single video. That is a recognized link, not a broken share
 * page: surface it with its own class so callers can explain what happened
 * and refuse to save a link-only entry that can never resolve.
 */
export class DouyinCreatorLinkError extends IngestError {
  readonly creatorId: string
  readonly finalUrl: string

  constructor(creatorId: string, finalUrl: string) {
    super('这个分享链接指向的是博主主页，不是单条视频。', {
      category: 'unsupported',
      retryable: false,
      hint: '请在抖音打开想收藏的那条视频，用该视频的「分享」复制链接后再添加。',
      nextAction: 'add-content',
      technical: `short link resolved to a creator page: ${creatorId}`,
    })
    this.name = 'DouyinCreatorLinkError'
    this.creatorId = creatorId
    this.finalUrl = finalUrl
  }
}

type DouyinTarget = { kind: 'video'; videoId: string } | { kind: 'short'; url: string }

function recognizeTarget(input: string): DouyinTarget | undefined {
  const text = input.trim()
  if (!text) return undefined
  if (/^\d+$/.test(text)) return { kind: 'video', videoId: text }

  const urls = extractUrls(text)
  // A direct video URL always wins over a short link (e.g. pasted text with both).
  for (const parsed of urls) {
    const id = videoIdFromDouyinUrl(parsed.toString())
    if (id !== undefined) return { kind: 'video', videoId: id }
  }
  for (const parsed of urls) {
    if (!isDouyinHost(parsed.hostname)) continue
    if (!isShortLinkHost(parsed.hostname)) continue
    if (parsed.pathname.replace(/\/+$/, '').length > 0) {
      return { kind: 'short', url: parsed.toString() }
    }
  }
  return undefined
}

function videoIdFromFinalUrl(finalUrl: string): string | undefined {
  const direct = videoIdFromDouyinUrl(finalUrl)
  if (direct !== undefined) return direct
  try {
    const parsed = new URL(finalUrl)
    const segments = parsed.pathname.split('/').filter((segment) => segment.length > 0)
    const last = segments[segments.length - 1]
    if (last !== undefined && /^\d+$/.test(last)) return last
  } catch {
    // fall through
  }
  return undefined
}

// ---------------------------------------------------------------------------
// Share page parsing
// ---------------------------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function findMatchingBrace(text: string, start: number): number {
  let depth = 0
  let inString = false
  let escaped = false
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i]
    if (inString) {
      if (escaped) {
        escaped = false
      } else if (ch === '\\') {
        escaped = true
      } else if (ch === '"') {
        inString = false
      }
      continue
    }
    if (ch === '"') {
      inString = true
      continue
    }
    if (ch === '{') depth += 1
    else if (ch === '}') {
      depth -= 1
      if (depth === 0) return i
    }
  }
  return -1
}

function extractRouterData(html: string): unknown {
  const marker = /window\._ROUTER_DATA\s*=\s*/.exec(html)
  if (!marker) throw parseFailed('window._ROUTER_DATA not found in share page')
  const start = html.indexOf('{', marker.index + marker[0].length)
  if (start < 0) throw parseFailed('window._ROUTER_DATA has no JSON object')
  const end = findMatchingBrace(html, start)
  if (end < 0) throw parseFailed('window._ROUTER_DATA JSON is truncated')
  const raw = html.slice(start, end + 1)
  try {
    return JSON.parse(raw) as unknown
  } catch (error) {
    throw parseFailed(
      `window._ROUTER_DATA is not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
    )
  }
}

function firstString(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === 'string') {
      const trimmed = value.trim()
      if (trimmed.length > 0) return trimmed
    }
  }
  return undefined
}

function firstUrl(value: unknown): string | undefined {
  if (!isRecord(value)) return undefined
  const list = value['url_list']
  if (!Array.isArray(list)) return undefined
  for (const item of list) {
    if (typeof item === 'string' && item.trim().length > 0) return item.trim()
  }
  return undefined
}

function numericValue(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return undefined
}

function pickVideoItem(loaderData: Record<string, unknown>): Record<string, unknown> | undefined {
  function itemFrom(value: unknown): Record<string, unknown> | undefined {
    if (!isRecord(value)) return undefined
    const videoInfoRes = value['videoInfoRes']
    if (!isRecord(videoInfoRes)) return undefined
    const itemList = videoInfoRes['item_list']
    if (!Array.isArray(itemList) || itemList.length === 0) return undefined
    const first = itemList[0]
    return isRecord(first) ? first : undefined
  }

  const entries = Object.entries(loaderData).filter(([, value]) => isRecord(value))
  const rank = (key: string, value: unknown): number => {
    if (key.includes('video_(id)/page')) return 0
    if (key.includes('note_(id)/page')) return 2
    if (isRecord(value) && 'videoInfoRes' in value) return 1
    return 3
  }
  const ordered = entries
    .map(([key, value], index) => ({ key, value, index, rank: rank(key, value) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)

  for (const entry of ordered) {
    const item = itemFrom(entry.value)
    if (item !== undefined) return item
  }
  return undefined
}

/**
 * Pure parser for a Douyin mobile share page HTML.
 * Missing metadata stays absent; a missing title is returned as `''`.
 */
export function parseDouyinSharePage(html: string): DouyinVideoInfo {
  if (typeof html !== 'string' || html.length === 0) throw parseFailed('share page is empty')

  const root = extractRouterData(html)
  if (!isRecord(root)) throw parseFailed('window._ROUTER_DATA is not an object')
  const loaderData = root['loaderData']
  if (!isRecord(loaderData)) throw parseFailed('loaderData missing')

  const item = pickVideoItem(loaderData)
  if (item === undefined) throw parseFailed('videoInfoRes.item_list[0] missing')

  const video = isRecord(item['video']) ? item['video'] : undefined
  const playAddr = video !== undefined && isRecord(video['play_addr']) ? video['play_addr'] : undefined
  const rawMediaUrl = firstUrl(playAddr)
  if (rawMediaUrl === undefined) throw parseFailed('video.play_addr.url_list[0] missing')
  const mediaUrl = rawMediaUrl.replace(/playwm/g, 'play')

  const rawId = item['aweme_id'] ?? item['video_id'] ?? item['awemeId']
  let videoId = ''
  if (typeof rawId === 'string' && rawId.trim() !== '') videoId = rawId.trim()
  else if (typeof rawId === 'number' && Number.isFinite(rawId)) videoId = String(rawId)

  const desc = typeof item['desc'] === 'string' ? item['desc'].trim() : ''
  const author = isRecord(item['author']) ? item['author'] : undefined
  const authorName = author === undefined ? undefined : firstString(author['nickname'], author['name'])

  let coverUrl: string | undefined
  if (video !== undefined) {
    coverUrl =
      firstUrl(video['cover']) ?? firstUrl(video['origin_cover']) ?? firstUrl(video['dynamic_cover'])
  }

  const durationMs = numericValue(video?.['duration'] ?? item['duration'])
  const durationSeconds =
    durationMs !== undefined && durationMs > 0 ? Math.round(durationMs / 1000) : undefined

  const createTime = numericValue(item['create_time'])
  let publishedAt: string | undefined
  if (createTime !== undefined && createTime > 0) {
    const date = new Date(createTime * 1000)
    if (!Number.isNaN(date.getTime())) publishedAt = date.toISOString()
  }

  const info: DouyinVideoInfo = { videoId, title: desc, mediaUrl }
  if (authorName !== undefined) info.authorName = authorName
  if (coverUrl !== undefined) info.coverUrl = coverUrl
  if (durationSeconds !== undefined) info.durationSeconds = durationSeconds
  if (publishedAt !== undefined) info.publishedAt = publishedAt
  return info
}

// ---------------------------------------------------------------------------
// ttwid + resolver
// ---------------------------------------------------------------------------

export interface FetchDouyinTtwidOptions {
  fetchImpl?: typeof fetch
  signal?: AbortSignal
  timeoutMs?: number
}

function cookieTtwidFromHeaderValues(values: string[]): string | undefined {
  for (const value of values) {
    const match = /(?:^|[;,\s])ttwid=([^;,\s]+)/.exec(value)
    if (match && match[1]) return match[1]
  }
  return undefined
}

/**
 * Register a ttwid device cookie. Failure is non-fatal by contract: the
 * caller may still attempt the share page without a cookie, so this function
 * never throws and returns `undefined` on any failure.
 */
export async function fetchDouyinTtwid(options: FetchDouyinTtwidOptions = {}): Promise<string | undefined> {
  const fetchImpl = options.fetchImpl ?? fetch
  const timeoutMs = options.timeoutMs ?? 10_000
  const signal = withTimeout(options.signal, timeoutMs)
  try {
    const response = await fetchImpl(DOUYIN_ENDPOINTS.ttwid, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/plain, */*',
      },
      body: JSON.stringify(TTWID_BODY),
      signal,
    })
    const headers = response.headers as Headers & { getSetCookie?: () => string[] }
    let cookies: string[] = []
    if (typeof headers?.getSetCookie === 'function') {
      try {
        const values = headers.getSetCookie()
        if (Array.isArray(values)) cookies = values.filter((value): value is string => typeof value === 'string')
      } catch {
        // fall back to headers.get below
      }
    }
    if (cookies.length === 0) {
      const combined = typeof headers?.get === 'function' ? headers.get('set-cookie') : null
      if (typeof combined === 'string' && combined.length > 0) cookies = [combined]
    }
    return cookieTtwidFromHeaderValues(cookies)
  } catch {
    return undefined
  }
}

export interface ResolveDouyinOptions {
  fetchImpl?: typeof fetch
  signal?: AbortSignal
  timeoutMs?: number
  ttwid?: string
  /** Use the mobile User-Agent (default true). */
  mobile?: boolean
}

function douyinHttpError(status: number): IngestError {
  const classified = classifyHttpStatus(status, { service: '抖音', feature: 'collection' })
  return new IngestError(classified.message, {
    category: classified.category,
    retryable: classified.retryable,
    hint: classified.hint,
    nextAction: classified.nextAction,
    technical: `HTTP ${status}`,
    status,
  })
}

function pageHeaders(cookie: string | undefined, userAgent: string): Record<string, string> {
  const headers: Record<string, string> = {
    'User-Agent': userAgent,
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'zh-CN,zh;q=0.9',
  }
  if (cookie !== undefined) headers['Cookie'] = cookie
  return headers
}

/**
 * Resolve one Douyin video URL (direct video URL, short link, or share text
 * containing one) to metadata + a watermark-free media URL. No retries here.
 */
export async function resolveDouyinVideo(
  url: string,
  options: ResolveDouyinOptions = {},
): Promise<DouyinVideoInfo> {
  const target = recognizeTarget(url)
  if (target === undefined) throw unrecognizedInput()

  const fetchImpl = options.fetchImpl ?? fetch
  const timeoutMs = options.timeoutMs ?? 15_000
  const signal = withTimeout(options.signal, timeoutMs)
  const userAgent = options.mobile === false ? DOUYIN_DESKTOP_USER_AGENT : DOUYIN_MOBILE_USER_AGENT

  const ttwid =
    options.ttwid !== undefined
      ? options.ttwid
      : await fetchDouyinTtwid({
          fetchImpl,
          signal,
          timeoutMs: Math.min(timeoutMs, 10_000),
        })
  const cookie = ttwid !== undefined && ttwid !== '' ? `ttwid=${ttwid}` : undefined
  const headers = pageHeaders(cookie, userAgent)

  let videoId: string
  if (target.kind === 'video') {
    videoId = target.videoId
  } else {
    let finalUrl: string
    try {
      const response = await fetchImpl(target.url, {
        method: 'GET',
        redirect: 'follow',
        headers,
        signal,
      })
      if (!response.ok) throw douyinHttpError(response.status)
      finalUrl = response.url
      try {
        await response.body?.cancel()
      } catch {
        // body may already be consumed or absent in test doubles
      }
    } catch (error) {
      if (error instanceof IngestError) throw error
      throw toIngestError(error, {
        category: 'network',
        message: '网络连接失败，暂时无法解析抖音链接。',
        retryable: true,
        nextAction: 'retry',
      })
    }
    const creatorId = creatorIdFromDouyinUrl(finalUrl)
    if (creatorId !== undefined) throw new DouyinCreatorLinkError(creatorId, finalUrl)
    const resolvedId = videoIdFromFinalUrl(finalUrl)
    if (resolvedId === undefined) {
      throw parseFailed(`short link resolved without a numeric video id: ${finalUrl}`)
    }
    videoId = resolvedId
  }

  const shareUrl = DOUYIN_ENDPOINTS.share(videoId)
  let html: string
  try {
    const response = await fetchImpl(shareUrl, {
      method: 'GET',
      redirect: 'follow',
      headers,
      signal,
    })
    if (!response.ok) throw douyinHttpError(response.status)
    html = await response.text()
  } catch (error) {
    if (error instanceof IngestError) throw error
    throw toIngestError(error, {
      category: 'network',
      message: '网络连接失败，暂时无法解析抖音链接。',
      retryable: true,
      nextAction: 'retry',
    })
  }

  const info = parseDouyinSharePage(html)
  if (info.videoId === '') info.videoId = videoId
  return info
}
