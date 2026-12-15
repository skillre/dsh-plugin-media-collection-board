/**
 * Tag names and source (caption) hashtags (design v0.3 §5.1–5.2).
 *
 * Pure functions with no Node or browser dependencies: usable from the Host,
 * the Client and tests alike. Nothing here touches storage or the network.
 *
 * Three distinct notions (never mix them):
 * - display name: `normalizeTagDisplayName` — the word-list spelling;
 * - comparison key: `tagKey` — lowercase with ALL whitespace removed, so
 *   `AI 工具` and `AI工具` resolve to the same tag;
 * - AI-new-tag validity: `isValidAiTagName` — the 2–16 code-point contract.
 *   Platform hashtags are NOT subject to that length limit.
 */

export const AI_TAG_MAX_CHARS = 16
export const AI_TAG_MIN_CHARS = 2
/** Target length communicated to the model; hard validation uses 16. */
export const AI_TAG_TARGET_CHARS = 12

// ---------------------------------------------------------------------------
// Display name / key
// ---------------------------------------------------------------------------

/** Paired wrapping quote characters: opener → expected closer. */
const WRAPPING_QUOTE_PAIRS: Readonly<Record<string, string>> = {
  '"': '"',
  "'": "'",
  '“': '”',
  '”': '”',
  '‘': '’',
  '’': '’',
  '「': '」',
  '『': '』',
  '《': '》',
  '〈': '〉',
  '`': '`',
}

const TRAILING_SENTENCE_PUNCTUATION = /[\s。．.！!？?；;，,、：:…]+$/u

/**
 * Normalize a tag's display name (design §5.1):
 * Unicode NFKC, trim, strip leading `#`/`＃`, collapse internal whitespace to a
 * single space, strip wrapping quotes and trailing sentence punctuation.
 * Length is intentionally NOT truncated: platform topics keep their full
 * name and only the capsule display shortens them.
 */
export function normalizeTagDisplayName(raw: string): string {
  if (typeof raw !== 'string') return ''
  let s = raw
    .normalize('NFKC')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim()
  for (let round = 0; round < 16 && s.length > 0; round += 1) {
    const before = s
    let strippedLeadingHash = false
    while (s.startsWith('#')) {
      s = s.slice(1).trimStart()
      strippedLeadingHash = true
    }
    s = s.replace(/\s+/g, ' ').trim()
    s = s.replace(TRAILING_SENTENCE_PUNCTUATION, '').trim()
    while (s.length >= 2) {
      const first = s[0]!
      const last = s[s.length - 1]!
      if (WRAPPING_QUOTE_PAIRS[first] !== last) break
      s = s.slice(1, -1).trim()
    }
    // A trailing `#` is only a closing hashtag marker when the input was also
    // written with a leading `#`; `C#` / `F#` keep their hash.
    if (strippedLeadingHash) s = s.replace(/#+$/u, '').trim()
    s = s.replace(/\s+/g, ' ').trim()
    if (s === before) break
  }
  return s
}

/**
 * Comparison key: display name lowercased (Latin) with ALL whitespace removed.
 * `AI 工具`, `ai工具` and `AI\t工具` share the key `ai工具`.
 */
export function tagKey(name: string): string {
  return normalizeTagDisplayName(name).toLowerCase().replace(/\s+/gu, '')
}

// ---------------------------------------------------------------------------
// Hashtag extraction (source platform topics)
// ---------------------------------------------------------------------------

/** Characters that end a hashtag token. `#` itself starts the next topic. */
const HASHTAG_STOP = /[\s#＃，。！？；：、,.!?;:…（）()\[\]【】{}｛｝《》〈〉「」『』“”‘’"'`]/u

/** URL tokens: hashes inside these are fragments / anchors, never topics. */
const URL_TOKEN = /(?:[a-zA-Z][a-zA-Z0-9+.-]*:\/\/|www\.)[^\s<>"'，。！？；、）】》」』]+/g

function hashesAtLineStartHeadings(text: string, hashIndex: number): boolean {
  let lineStart = text.lastIndexOf('\n', hashIndex - 1) + 1
  // Allow up to three leading spaces / tabs like CommonMark ATX headings.
  while (lineStart < hashIndex && (text[lineStart] === ' ' || text[lineStart] === '\t')) {
    lineStart += 1
  }
  // Everything between the line start and this hash must already be hashes.
  const prefix = text.slice(lineStart, hashIndex)
  if (!/^[#＃]*$/u.test(prefix)) return false
  // A Markdown heading is a run of 1–6 hashes followed by whitespace or EOL.
  // `#AI工具` (no space) is a hashtag, not a heading.
  const rest = text.slice(hashIndex)
  const match = /^[#＃]{1,6}(?=[\s]|$)/u.exec(rest)
  return match !== null && match[0].length > 0 && prefix.length + match[0].length <= 6
}

function isWordInternalHash(text: string, hashIndex: number): boolean {
  if (hashIndex <= 0) return false
  const prev = text[hashIndex - 1]!.normalize('NFKC')
  return /[A-Za-z0-9_]/u.test(prev)
}

export interface ExtractedHashtag {
  /** Original source token including its `#` / `＃` prefix, unnormalized. */
  raw: string
  /** Normalized display name (no leading `#`). */
  name: string
  /** Comparison key (`tagKey(name)`). */
  key: string
}

/**
 * Extract real hashtags from raw platform caption text (design §5.2).
 *
 * Recognises half-width `#` and full-width `＃`; a topic ends at whitespace,
 * a newline, sentence punctuation or another `#` (so consecutive topics work).
 * URL fragments, word-internal hashes (`C#`, `F#`) and Markdown headings are
 * ignored. Deduplicates by comparison key, keeping the first occurrence.
 * Platform topics keep their full name (no AI length limit).
 */
export function extractHashtags(raw: string | undefined): ExtractedHashtag[] {
  if (typeof raw !== 'string' || raw.length === 0) return []

  const urlSpans: Array<[number, number]> = []
  URL_TOKEN.lastIndex = 0
  for (let match = URL_TOKEN.exec(raw); match !== null; match = URL_TOKEN.exec(raw)) {
    urlSpans.push([match.index, match.index + match[0].length])
  }
  const inUrl = (index: number): boolean => {
    for (const [start, end] of urlSpans) {
      if (index >= start && index < end) return true
      if (start > index) break
    }
    return false
  }

  const out: ExtractedHashtag[] = []
  const seen = new Set<string>()
  let i = 0
  while (i < raw.length) {
    const ch = raw[i]!
    if (ch !== '#' && ch !== '＃') {
      i += 1
      continue
    }
    if (inUrl(i) || isWordInternalHash(raw, i) || hashesAtLineStartHeadings(raw, i)) {
      i += 1
      continue
    }
    let j = i + 1
    while (j < raw.length && !HASHTAG_STOP.test(raw[j]!)) j += 1
    const nameRaw = raw.slice(i + 1, j)
    const name = normalizeTagDisplayName(nameRaw)
    if (name.length > 0) {
      const key = tagKey(name)
      if (key.length > 0 && !seen.has(key)) {
        seen.add(key)
        out.push({ raw: raw.slice(i, j), name, key })
      }
    }
    // Continue at the terminator; a following `#` starts the next topic.
    i = j > i ? j : i + 1
  }
  return out
}

// ---------------------------------------------------------------------------
// AI new-tag name validation
// ---------------------------------------------------------------------------

/**
 * Tokens that are too generic on their own. A name made ONLY of these tokens
 * (e.g. `视频`, `干货分享`, `知识 分享`) is rejected for AI-created tags.
 */
const GENERIC_TAG_TOKENS: ReadonlySet<string> = new Set([
  '视频',
  '内容',
  '分享',
  '干货',
  '知识',
  '技巧',
  '方法',
  '经验',
  '教程',
  '推荐',
  '好物',
  '记录',
  '日常',
  '生活',
  '攻略',
  '指南',
  '总结',
  '心得',
  '感悟',
  '科普',
  '观点',
  '思考',
  '学习',
  '成长',
  '思维',
  '认知',
  '短视频',
  '自媒体',
  '博主',
  '博主分享',
  'video',
  'videos',
  'content',
  'sharing',
  'tips',
  'knowledge',
  'vlog',
])

/** Known generic compounds that are still generic with the spaces removed. */
const GENERIC_TAG_KEYS: ReadonlySet<string> = new Set([
  '干货分享',
  '知识分享',
  '内容分享',
  '视频分享',
  '经验分享',
  '好物分享',
  '技巧分享',
  '知识干货',
  '实用干货',
  '实用技巧',
  '生活日常',
  '日常生活',
  '个人成长',
  '自我提升',
  '内容创作',
  '自媒体运营',
])

const SENTENCE_PUNCTUATION = /[。．.！!？?，,；;：:、…]/u
const FORBIDDEN_QUOTES = /["'“”‘’「」『』《》〈〉`]/u

/**
 * Validate an ALREADY-normalized AI-created tag name.
 * Requires: normalized form, 2–16 Unicode code points, at least one letter or
 * number, no `#`, no sentence punctuation, and not solely generic words.
 * Pure emoji / blank names are rejected. Platform topics never use this.
 */
export function isValidAiTagName(name: string): boolean {
  if (typeof name !== 'string' || name.length === 0) return false
  const normalized = normalizeTagDisplayName(name)
  if (normalized.length === 0 || normalized !== name) return false
  const chars = Array.from(normalized)
  if (chars.length < AI_TAG_MIN_CHARS || chars.length > AI_TAG_MAX_CHARS) return false
  if (/[#＃]/u.test(normalized)) return false
  if (/[\u0000-\u001F\u007F]/u.test(normalized)) return false
  if (SENTENCE_PUNCTUATION.test(normalized)) return false
  if (FORBIDDEN_QUOTES.test(normalized)) return false
  if (!/[\p{L}\p{N}]/u.test(normalized)) return false

  const lower = normalized.toLowerCase()
  const compact = lower.replace(/\s+/gu, '')
  if (GENERIC_TAG_KEYS.has(compact)) return false
  if (isOnlyGenericTokens(compact)) return false
  return true
}

/**
 * True when the compact (lowercase, space-free) name can be split ENTIRELY
 * into generic tokens — `视频内容` = 视频 + 内容, `干货知识`, `videotips`.
 * A generic word combined with a specific one (`知识管理`, `视频剪辑`) is not
 * entirely generic and stays allowed.
 */
function isOnlyGenericTokens(compact: string): boolean {
  if (compact.length === 0) return false
  const tokens = Array.from(GENERIC_TAG_TOKENS).filter((token) => token.length > 0)
  const reachable = new Array<boolean>(compact.length + 1).fill(false)
  reachable[0] = true
  for (let i = 0; i < compact.length; i += 1) {
    if (reachable[i] !== true) continue
    for (const token of tokens) {
      if (compact.startsWith(token, i)) reachable[i + token.length] = true
    }
  }
  return reachable[compact.length] === true
}
