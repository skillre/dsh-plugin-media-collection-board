/**
 * Link extraction and platform recognition for the collection board.
 *
 * Pure functions only: no fetch, no filesystem. The ingestion layer resolves
 * short links; this module decides what a pasted text contains and whether a
 * URL is a video, a creator homepage, or unsupported.
 */

import type { LinkKind, PlatformId, RawLinkCandidate } from './types.js'

const URL_IN_TEXT = /https?:\/\/[^\s<>"'`，。！？、；：）】》」』]+/gi
const BARE_DOUYIN_SHORT = /(?:^|[\s（(【「])((?:v|www)\.douyin\.com\/[A-Za-z0-9_\-]+)/gi
const TRAILING = /[.,;:!?)\]}>"'”’…，。！？；：、）】》」』]+$/u

/** Strip trailing punctuation that belongs to the sentence rather than the URL. */
export function cleanUrl(candidate: string): string {
  let url = candidate.trim()
  for (let previous = ''; previous !== url; ) {
    previous = url
    url = url.replace(TRAILING, '')
  }
  // A closing bracket inside a URL path may be legitimate (rare); only drop an
  // unmatched trailing parenthesis, which is far more often prose punctuation.
  try {
    const parsed = new URL(url)
    const open = (url.match(/\(/g) ?? []).length
    const close = (url.match(/\)/g) ?? []).length
    if (close > open) url = url.slice(0, -1)
    return parsed.toString()
  } catch {
    return url
  }
}

/** Extract http(s) URLs from arbitrary share text, including bare short links. */
export function extractUrls(text: string): string[] {
  const found: string[] = []
  for (const match of text.matchAll(URL_IN_TEXT)) {
    const cleaned = cleanUrl(match[0])
    if (cleaned !== '') found.push(cleaned)
  }
  if (found.length === 0) {
    for (const match of text.matchAll(BARE_DOUYIN_SHORT)) {
      const raw = match[1]
      if (raw !== undefined) found.push(cleanUrl(`https://${raw}`))
    }
  }
  const seen = new Set<string>()
  const unique: string[] = []
  for (const url of found) {
    if (seen.has(url)) continue
    seen.add(url)
    unique.push(url)
  }
  return unique
}

/** Normalize a URL for dedupe/display; strips tracking queries and fragments. */
export function normalizeUrl(raw: string): string {
  try {
    const url = new URL(cleanUrl(raw))
    url.hash = ''
    url.hostname = url.hostname.toLowerCase().replace(/^www\./, '')
    if ((url.protocol === 'https:' && url.port === '443') || (url.protocol === 'http:' && url.port === '80')) {
      url.port = ''
    }
    const params = new URLSearchParams()
    for (const [key, value] of url.searchParams) {
      if (/^(utm_|share_|from$|is_from|timestamp|tt_from|enter_from|app$|sec_uid$|did$|iid$|with_sec_did)/i.test(key)) continue
      params.append(key, value)
    }
    const query = params.toString()
    url.search = query === '' ? '' : `?${query}`
    let out = url.toString()
    if (out.endsWith('/') && url.pathname !== '/') out = out.slice(0, -1)
    return out
  } catch {
    return raw.trim()
  }
}

function isDouyinHost(host: string): boolean {
  const h = host.toLowerCase()
  return h === 'douyin.com' || h.endsWith('.douyin.com') || h === 'iesdouyin.com' || h.endsWith('.iesdouyin.com')
}

/** Recognize a single URL. Never throws; malformed input becomes `unsupported`. */
export function classifyUrl(raw: string): RawLinkCandidate {
  let parsed: URL
  try {
    parsed = new URL(cleanUrl(raw))
  } catch {
    return { url: raw, kind: 'unsupported', reason: '无法识别这个链接。' }
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { url: raw, kind: 'unsupported', reason: '只支持 http(s) 链接。' }
  }
  if (!isDouyinHost(parsed.hostname)) {
    return {
      url: normalizeUrl(raw),
      kind: 'unsupported',
      reason: '目前只支持抖音链接；其他渠道后续支持。',
    }
  }
  const platform: PlatformId = 'douyin'
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '')
  const path = parsed.pathname

  const videoMatch = path.match(/\/(?:share\/)?video\/(\d+)/)
  if (videoMatch?.[1] !== undefined) {
    return { url: normalizeUrl(raw), kind: 'video', platform, videoId: videoMatch[1] }
  }
  const creatorMatch = path.match(/\/(?:share\/)?user\/([^/?#]+)/)
  if (creatorMatch?.[1] !== undefined) {
    return {
      url: normalizeUrl(raw),
      kind: 'creator',
      platform,
      creatorIdOnPlatform: decodeURIComponent(creatorMatch[1]),
    }
  }
  if (/\/(?:share\/)?note\/\d+/.test(path)) {
    return { url: normalizeUrl(raw), kind: 'unsupported', platform, reason: '首版只支持视频，暂不支持图文作品。' }
  }
  if (host === 'v.douyin.com' && path.length > 1) {
    return { url: normalizeUrl(raw), kind: 'video', platform }
  }
  return {
    url: normalizeUrl(raw),
    kind: 'unsupported',
    platform,
    reason: '没有从这个抖音链接里认出视频或博主主页。',
  }
}

/** Extract + classify every link in a pasted share text. */
export function recognizeLinks(text: string): RawLinkCandidate[] {
  return extractUrls(text).map(classifyUrl)
}

export function isLinkKind(kind: string): kind is LinkKind {
  return kind === 'video' || kind === 'creator' || kind === 'unsupported'
}

/** Dedupe key once a numeric video id is known. */
export function videoKey(platform: PlatformId, videoId: string): string {
  return `video:${platform}:${videoId}`
}

/** Fallback dedupe key before the video id is resolved. */
export function urlKey(url: string): string {
  return `url:${normalizeUrl(url)}`
}

/** Canonical dedupe key for an entry. */
export function canonicalKeyFor(platform: PlatformId, videoId: string | undefined, url: string): string {
  return videoId !== undefined && videoId !== '' ? videoKey(platform, videoId) : urlKey(url)
}

/** Human-readable host label for a platform. */
export function platformLabel(platform: PlatformId): string {
  return platform === 'douyin' ? '抖音' : platform
}

/**
 * Normalize a creator-scoped category name: trim, collapse spaces, remove topic
 * marks and quotes. Two names with the same normalized form are the same category
 * under one creator.
 */
export function normalizeCategoryName(name: string): string {
  return name
    .trim()
    .replace(/^#+/, '')
    .replace(/^话题[：:\s]*/, '')
    .replace(/^["'“”‘’「」『』]+|["'“”‘’「」『』]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24)
}
