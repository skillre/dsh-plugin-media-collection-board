import { describe, expect, it } from 'vitest'
import {
  AI_TAG_MAX_CHARS,
  extractHashtags,
  isValidAiTagName,
  normalizeTagDisplayName,
  tagKey,
} from '../src/tags.js'

// ---------------------------------------------------------------------------
// normalizeTagDisplayName
// ---------------------------------------------------------------------------

describe('normalizeTagDisplayName', () => {
  it.each([
    ['  # AI   工具  ', 'AI 工具'],
    ['#AI工具', 'AI工具'],
    [' ＃AI工具', 'AI工具'],
    ['## AI工具', 'AI工具'],
    ['AI\u3000工具', 'AI 工具'],
    ['AI\u00A0工具', 'AI 工具'],
    ['「AI工具」', 'AI工具'],
    ['“ AI 工具 ”', 'AI 工具'],
    ['"AI 工具"', 'AI 工具'],
    ['《效率提升》', '效率提升'],
    ['#「效率提升」', '效率提升'],
    ['效率提升！', '效率提升'],
    ['AI工具。', 'AI工具'],
    ['AI工具，', 'AI工具'],
    ['「AI工具。」', 'AI工具'],
    ['#AI工具#', 'AI工具'],
    ['C#', 'C#'],
    ['F#', 'F#'],
    ['  C#  ', 'C#'],
    ['\u200BAI工具\uFEFF', 'AI工具'],
    ['', ''],
    ['   ', ''],
    ['#', ''],
    ['「」', ''],
    ['。。。', ''],
    ['# #', ''],
  ])('normalizes %j to %j', (raw, expected) => {
    expect(normalizeTagDisplayName(raw)).toBe(expected)
  })

  it('is idempotent', () => {
    for (const raw of ['#「AI 工具」', '  "内容   方法"  ', '## AI工具！', '#AI工具#', 'C#']) {
      const once = normalizeTagDisplayName(raw)
      expect(normalizeTagDisplayName(once)).toBe(once)
    }
  })

  it('tolerates non-string input at runtime', () => {
    expect(normalizeTagDisplayName(undefined as unknown as string)).toBe('')
    expect(normalizeTagDisplayName(42 as unknown as string)).toBe('')
  })

  it('never truncates long platform topics', () => {
    const long = '超'.repeat(40)
    expect(normalizeTagDisplayName(`#${long}`)).toBe(long)
    expect(Array.from(normalizeTagDisplayName(`#${long}`)).length).toBe(40)
  })
})

// ---------------------------------------------------------------------------
// tagKey
// ---------------------------------------------------------------------------

describe('tagKey', () => {
  it.each([
    ['AI 工具', 'ai工具'],
    ['AI工具', 'ai工具'],
    ['ai工具', 'ai工具'],
    ['ＡＩ　工具', 'ai工具'],
    ['AI\t工具', 'ai工具'],
    ['#「AI 工具」', 'ai工具'],
    ['C#', 'c#'],
    ['提示词 工程', '提示词工程'],
    ['', ''],
  ])('key of %j is %j', (raw, expected) => {
    expect(tagKey(raw)).toBe(expected)
  })

  it('treats differently-spaced and differently-cased spellings as the same key', () => {
    expect(tagKey('AI 工具')).toBe(tagKey('AI工具'))
    expect(tagKey('ai工具')).toBe(tagKey('ＡＩ工具'))
    expect(tagKey('知识 管理')).toBe(tagKey('知识管理'))
  })

  it('keeps long-topics key intact (no truncation)', () => {
    const long = '长'.repeat(35)
    expect(tagKey(long)).toBe(long)
  })
})

// ---------------------------------------------------------------------------
// extractHashtags
// ---------------------------------------------------------------------------

describe('extractHashtags', () => {
  it('extracts the design example', () => {
    expect(extractHashtags('今天聊聊 #AI工具 #效率提升！')).toEqual([
      { raw: '#AI工具', name: 'AI工具', key: 'ai工具' },
      { raw: '#效率提升', name: '效率提升', key: '效率提升' },
    ])
  })

  it('keeps raw original text while normalizing full-width prefixes', () => {
    expect(extractHashtags('＃AI工具 ＃效率提升！')).toEqual([
      { raw: '＃AI工具', name: 'AI工具', key: 'ai工具' },
      { raw: '＃效率提升', name: '效率提升', key: '效率提升' },
    ])
  })

  it('handles consecutive topics with no separator', () => {
    expect(extractHashtags('#AI工具#效率提升')).toEqual([
      { raw: '#AI工具', name: 'AI工具', key: 'ai工具' },
      { raw: '#效率提升', name: '效率提升', key: '效率提升' },
    ])
    expect(extractHashtags('#AI工具＃效率提升#提示词')).toEqual([
      { raw: '#AI工具', name: 'AI工具', key: 'ai工具' },
      { raw: '＃效率提升', name: '效率提升', key: '效率提升' },
      { raw: '#提示词', name: '提示词', key: '提示词' },
    ])
  })

  it('ends topics at Chinese and English punctuation and brackets', () => {
    expect(extractHashtags('（#AI工具）、#提示词，后面还有#知识管理。')).toEqual([
      { raw: '#AI工具', name: 'AI工具', key: 'ai工具' },
      { raw: '#提示词', name: '提示词', key: '提示词' },
      { raw: '#知识管理', name: '知识管理', key: '知识管理' },
    ])
    expect(extractHashtags('“#AI工具”和「#开源」')).toEqual([
      { raw: '#AI工具', name: 'AI工具', key: 'ai工具' },
      { raw: '#开源', name: '开源', key: '开源' },
    ])
  })

  it('accepts a hashtag glued to preceding Chinese text', () => {
    expect(extractHashtags('今天聊聊#AI工具，好')).toEqual([
      { raw: '#AI工具', name: 'AI工具', key: 'ai工具' },
    ])
  })

  it('ignores C# / F# word-internal hashes and URL fragments', () => {
    expect(extractHashtags('我在学 C# 和 F#，链接 https://a.example/#top')).toEqual([])
    expect(extractHashtags('foo#bar baz#qux')).toEqual([])
    expect(extractHashtags('看 https://a.example/#top 和 http://b.example/#frag')).toEqual([])
    expect(extractHashtags('www.example.com/#section 也不提')).toEqual([])
    expect(extractHashtags('全角 Ｃ＃ 和 Ｆ＃')).toEqual([])
  })

  it('still extracts real topics next to a URL or C#', () => {
    expect(extractHashtags('https://a.example/#top #真话题')).toEqual([
      { raw: '#真话题', name: '真话题', key: '真话题' },
    ])
    expect(extractHashtags('我在学 C# 和 F#，#编程 真有趣')).toEqual([
      { raw: '#编程', name: '编程', key: '编程' },
    ])
  })

  it('ignores Markdown headings but keeps inline hashtags and line-start topics', () => {
    expect(extractHashtags('# 标题\n## 二级标题\n正文 #话题 #另一个')).toEqual([
      { raw: '#话题', name: '话题', key: '话题' },
      { raw: '#另一个', name: '另一个', key: '另一个' },
    ])
    expect(extractHashtags('  # 标题\n话题内容 #话题')).toEqual([
      { raw: '#话题', name: '话题', key: '话题' },
    ])
    expect(extractHashtags('#AI工具\n正文')).toEqual([
      { raw: '#AI工具', name: 'AI工具', key: 'ai工具' },
    ])
    expect(extractHashtags('# 标题 #话题')).toEqual([
      { raw: '#话题', name: '话题', key: '话题' },
    ])
    expect(extractHashtags('今天 # AI工具 结束')).toEqual([])
  })

  it('deduplicates by key keeping the first occurrence and its spelling', () => {
    expect(extractHashtags('#AI工具 #ai工具 #ＡＩ工具 #效率提升 #AI工具')).toEqual([
      { raw: '#AI工具', name: 'AI工具', key: 'ai工具' },
      { raw: '#效率提升', name: '效率提升', key: '效率提升' },
    ])
  })

  it('applies display normalization to extracted topic names', () => {
    expect(extractHashtags('## ＃AI工具！')).toEqual([
      { raw: '＃AI工具', name: 'AI工具', key: 'ai工具' },
    ])
  })

  it('normalizes long topics without truncation', () => {
    const long = '超'.repeat(40)
    expect(extractHashtags(`前文 #${long} 后文`)).toEqual([
      { raw: `#${long}`, name: long, key: long },
    ])
  })

  it('handles hashtags with underscores, hyphens and digits', () => {
    expect(extractHashtags('#ChatGPT_4o #AI-工具 #3D打印')).toEqual([
      { raw: '#ChatGPT_4o', name: 'ChatGPT_4o', key: 'chatgpt_4o' },
      { raw: '#AI-工具', name: 'AI-工具', key: 'ai-工具' },
      { raw: '#3D打印', name: '3D打印', key: '3d打印' },
    ])
  })

  it.each([
    ['empty', ''],
    ['plain text', '没有话题'],
    ['hash only', '#'],
    ['hash and spaces', '# # ##'],
    ['sentence punctuation only', '#。 #！'],
    ['undefined', undefined],
    ['non-string', 42 as unknown as string],
  ])('returns [] for %s', (_label, raw) => {
    expect(extractHashtags(raw)).toEqual([])
  })

  it('lets Chinese full stop end a topic even when attached to the next one', () => {
    expect(extractHashtags('#AI工具。#效率提升')).toEqual([
      { raw: '#AI工具', name: 'AI工具', key: 'ai工具' },
      { raw: '#效率提升', name: '效率提升', key: '效率提升' },
    ])
  })
})

// ---------------------------------------------------------------------------
// isValidAiTagName
// ---------------------------------------------------------------------------

describe('isValidAiTagName', () => {
  it('exposes the 16-code-point hard limit', () => {
    expect(AI_TAG_MAX_CHARS).toBe(16)
  })

  it.each([
    'AI 工具',
    'AI工具',
    '效率提升',
    '知识管理',
    'ChatGPT',
    '提示词工程',
    'RAG 检索',
    '视频剪辑',
    'AI 视频',
    '知识 管理',
    'a1',
    '12',
    '甲'.repeat(16),
    '丙'.repeat(12),
    '工具',
  ])('accepts %j', (name) => {
    expect(isValidAiTagName(name)).toBe(true)
  })

  it.each([
    ['empty', ''],
    ['space', ' '],
    ['one char', 'A'],
    ['one digit', '1'],
    ['one CJK char', '甲'],
    ['17 chars', '甲'.repeat(17)],
    ['17 code points with emoji', `${'甲'.repeat(15)}🔥🔥`],
    ['leading hash', '#AI工具'],
    ['trailing hash', 'AI工具#'],
    ['inner hash', 'AI#工具'],
    ['full-width hash', 'AI工具＃'],
    ['leading hash with space', '# AI工具'],
    ['trailing full stop', 'AI工具。'],
    ['trailing full stop (normalizable)', 'AI工具.'],
    ['inner full stop', 'AI。工具'],
    ['question mark', '为什么火？'],
    ['inner exclamation', 'AI！工具'],
    ['inner comma', 'AI，工具'],
    ['inner colon', 'AI：工具'],
    ['wrapping quotes left over', '「AI 工具」'],
    ['not normalized: leading space', ' AI工具'],
    ['not normalized: double space', 'AI  工具'],
    ['not normalized: tab', 'AI\t工具'],
    ['not normalized: full-width letters', 'ＡＩ工具'],
    ['not normalized: trailing space', 'AI工具 '],
    ['emoji only', '🔥🔥'],
    ['emoji + symbol only', '🔥✨'],
    ['punctuation + emoji', '！？🔥'],
    ['symbols only', '+++'],
    ['generic video', '视频'],
    ['generic content', '内容'],
    ['generic share', '分享'],
    ['generic useful', '干货'],
    ['generic knowledge', '知识'],
    ['generic skills', '技巧'],
    ['generic two words', '干货 分享'],
    ['generic compound no space', '干货分享'],
    ['generic compound 知识分享', '知识分享'],
    ['generic compound 视频内容', '视频内容'],
    ['generic compound 干货知识', '干货知识'],
    ['generic compound 知识技巧', '知识技巧'],
    ['generic compound 内容分享', '内容分享'],
    ['generic compound 分享干货内容', '分享干货内容'],
    ['generic all tokens', '视频 内容 分享'],
    ['generic vlog (case)', 'Vlog'],
    ['generic 方法', '方法'],
    ['generic 教程', '教程'],
    ['generic 推荐', '推荐'],
  ])('rejects %s (%j)', (_label, name) => {
    expect(isValidAiTagName(name)).toBe(false)
  })

  it('accepts a generic word combined with a specific one', () => {
    expect(isValidAiTagName('知识 管理')).toBe(true)
    expect(isValidAiTagName('视频 剪辑')).toBe(true)
    expect(isValidAiTagName('AI 视频')).toBe(true)
    expect(isValidAiTagName('干货 电商')).toBe(true)
  })

  it('tolerates non-string input at runtime', () => {
    expect(isValidAiTagName(undefined as unknown as string)).toBe(false)
    expect(isValidAiTagName(42 as unknown as string)).toBe(false)
  })

  it('does not apply to platform topics: extraction keeps long names', () => {
    const long = '平'.repeat(30)
    const tags = extractHashtags(`#${long}`)
    expect(tags).toHaveLength(1)
    expect(tags[0]!.name).toBe(long)
    expect(isValidAiTagName(tags[0]!.name)).toBe(false)
  })
})
