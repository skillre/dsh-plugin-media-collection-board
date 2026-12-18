import { describe, expect, it } from 'vitest'
import {
  DEFAULT_MAX_TRANSCRIPT_CHARS,
  MAX_SUGGESTED_CATEGORIES,
  buildSuggestionRequest,
  generateCategorySuggestion,
  normalizeCategoryName,
  parseSuggestionOutput,
  type SuggestionGenerateOptions,
  type SuggestionInput,
  type SuggestionLlm,
} from '../src/suggest.js'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type Chunk = Record<string, unknown>

function makeInput(overrides: Partial<SuggestionInput> = {}): SuggestionInput {
  return {
    entryId: 'entry-1',
    transcriptId: 'transcript-1',
    transcriptVersion: 3,
    transcriptText: '今天聊聊商业观察和内容方法。',
    title: '一条值得收藏的视频',
    authorName: '小林',
    existingCategories: [
      { id: 'category-1', name: '商业观察' },
      { id: 'category-2', name: '职场成长' },
    ],
    preferenceExamples: ['商业观察'],
    model: {
      provider: 'deepseek',
      model: 'deepseek-chat',
      reasoningEffort: 'medium',
      label: 'DeepSeek Chat',
    },
    now: '2026-12-14T12:00:00.000Z',
    ...overrides,
  }
}

function finish(kind = 'stop'): Chunk {
  return { type: 'finish', reason: { kind } }
}

function delta(text: string, index = 0): Chunk {
  return { type: 'text-delta', index, text }
}

function streamOf(chunks: Iterable<unknown>): AsyncIterable<unknown> {
  return (async function* () {
    for (const chunk of chunks) yield chunk
  })()
}

function fakeLlm(chunks: unknown[]): { llm: SuggestionLlm; requests: SuggestionGenerateOptions[] } {
  const requests: SuggestionGenerateOptions[] = []
  const llm: SuggestionLlm = {
    stream(options) {
      requests.push(options)
      return streamOf(chunks)
    },
  }
  return { llm, requests }
}

function answer(text: string): Chunk[] {
  return [delta(text), finish()]
}

function userTextOf(request: SuggestionGenerateOptions): string {
  return request.messages[0]!.content[0]!.text
}

// ---------------------------------------------------------------------------
// normalizeCategoryName
// ---------------------------------------------------------------------------

describe('normalizeCategoryName', () => {
  it.each([
    ['  # 商业   观察  ', '商业 观察'],
    ['「商业观察」', '商业观察'],
    ['“ 内容 方法 ”', '内容 方法'],
    ['话题：内容方法', '内容方法'],
    ['话题 内容方法', '内容方法'],
    ['#商业观察#', '商业观察'],
    ['C#', 'C#'],
    ['AI\u3000观察', 'AI 观察'],
    ['#「内容 方法」', '内容 方法'],
    ['"# AI 观察"', 'AI 观察'],
    ['\u200B商业观察\uFEFF', '商业观察'],
    ['   ', ''],
    ['', ''],
    ['话题', '话题'],
    ['话题营销', '话题营销'],
  ])('normalizes %j to %j', (raw, expected) => {
    expect(normalizeCategoryName(raw)).toBe(expected)
  })

  it('is idempotent', () => {
    for (const raw of ['#「商业 观察」', '话题: AI 观察', '#商业观察#', '  "内容  方法"  ']) {
      const once = normalizeCategoryName(raw)
      expect(normalizeCategoryName(once)).toBe(once)
    }
  })

  it('tolerates non-string input at runtime', () => {
    expect(normalizeCategoryName(undefined as unknown as string)).toBe('')
    expect(normalizeCategoryName(42 as unknown as string)).toBe('')
  })
})

// ---------------------------------------------------------------------------
// parseSuggestionOutput
// ---------------------------------------------------------------------------

describe('parseSuggestionOutput', () => {
  it('parses a fenced existing answer and normalizes the category name', () => {
    const raw = '```json\n{"kind":"existing","category":"#「商业观察」"}\n```'
    expect(parseSuggestionOutput(raw)).toEqual({ kind: 'existing', categoryName: '商业观察' })
  })

  it('parses prose around the JSON object', () => {
    const raw = '好的，结果如下：\n{"kind":"new","name":"  内容   方法 "}\n希望有帮助。'
    expect(parseSuggestionOutput(raw)).toEqual({ kind: 'new', name: '内容 方法' })
  })

  it('handles braces and escaped quotes inside JSON strings', () => {
    const raw = '结果：{"kind":"new","name":"AI {工具} 观察"} 完毕'
    expect(parseSuggestionOutput(raw)).toEqual({ kind: 'new', name: 'AI {工具} 观察' })

    const nested = '{"kind":"existing","category":"说 \\"你好\\" 的人"}'
    expect(parseSuggestionOutput(nested)).toEqual({ kind: 'existing', categoryName: '说 "你好" 的人' })
  })

  it('ignores extra keys beyond the decisive kind', () => {
    const raw = '{"kind":"new","name":"内容方法","confidence":0.87,"reason":"x"}'
    expect(parseSuggestionOutput(raw)).toEqual({ kind: 'new', name: '内容方法' })
  })

  it('skips non-directive balanced objects before the real answer', () => {
    const raw = '前置说明 {"note":"not json directive"} 答案 {"kind":"new","name":"内容方法"}'
    expect(parseSuggestionOutput(raw)).toEqual({ kind: 'new', name: '内容方法' })
  })

  it('returns none for a none answer', () => {
    expect(parseSuggestionOutput('{"kind":"none"}')).toEqual({ kind: 'none' })
    expect(parseSuggestionOutput('```json\n{"kind":"none"}\n```')).toEqual({ kind: 'none' })
  })

  it.each([
    ['empty', ''],
    ['whitespace', '   \n  '],
    ['garbage', 'not json at all'],
    ['unbalanced', '{"kind":"new","name":"内容方法"'],
    ['invalid trailing comma', '{"kind":"new","name":"内容方法",}'],
    ['unknown kind', '{"kind":"guess","name":"内容方法"}'],
    ['missing kind', '{"name":"内容方法"}'],
    ['kind casing', '{"kind":"New","name":"内容方法"}'],
    ['existing without category', '{"kind":"existing"}'],
    ['existing with non-string category', '{"kind":"existing","category":123}'],
    ['new without name', '{"kind":"new"}'],
    ['new with empty name', '{"kind":"new","name":"   "}'],
    ['new with quotes only', '{"kind":"new","name":"「」"}'],
    ['new with sentence punctuation', '{"kind":"new","name":"这是摘要。"}'],
    ['new with question mark', '{"kind":"new","name":"为什么火?"}'],
    ['new longer than 24 chars', JSON.stringify({ kind: 'new', name: '甲'.repeat(25) })],
    ['new with interior hashtag', '{"kind":"new","name":"商业#观察"}'],
    ['new with too many words', JSON.stringify({ kind: 'new', name: 'a b c d e f g h i' })],
    ['new with only punctuation', '{"kind":"new","name":"..."}'],
    ['top-level array of strings', '["kind","new"]'],
    ['top-level array wrapping a directive', '[{"kind":"new","name":"内容方法"}]'],
    ['top-level JSON string', '"{\\"kind\\":\\"none\\"}"'],
  ])('returns none for %s', (_label, raw) => {
    expect(parseSuggestionOutput(raw)).toEqual({ kind: 'none' })
  })

  it('accepts a new name at the 24-character boundary', () => {
    const name = '甲'.repeat(24)
    expect(parseSuggestionOutput(JSON.stringify({ kind: 'new', name }))).toEqual({ kind: 'new', name })
  })

  it('tolerates non-string input at runtime', () => {
    expect(parseSuggestionOutput(undefined as unknown as string)).toEqual({ kind: 'none' })
  })
})

// ---------------------------------------------------------------------------
// buildSuggestionRequest
// ---------------------------------------------------------------------------

describe('buildSuggestionRequest', () => {
  it('is deterministic and carries only the supplied model selection', () => {
    const input = makeInput()
    const a = buildSuggestionRequest(input)
    const b = buildSuggestionRequest(input)
    expect(a).toEqual(b)
    expect(a.provider).toBe('deepseek')
    expect(a.model).toBe('deepseek-chat')
    expect(a.reasoningEffort).toBe('medium')
    expect(a.signal).toBeUndefined()
    expect(a.messages).toHaveLength(1)
    expect(a.messages[0]!.role).toBe('user')
    expect(a.messages[0]!.content[0]!.type).toBe('text')
  })

  it('omits reasoningEffort when the model ref has none', () => {
    const request = buildSuggestionRequest(makeInput({
      model: { provider: 'p', model: 'm' },
    }))
    expect('reasoningEffort' in request).toBe(false)
    expect(request.provider).toBe('p')
    expect(request.model).toBe('m')
  })

  it('contains existing categories from the input only, plus preference examples', () => {
    const request = buildSuggestionRequest(makeInput({
      existingCategories: [
        { id: 'category-a', name: '仅甲主题' },
        { id: 'category-b', name: '仅乙主题' },
      ],
      preferenceExamples: ['旧偏好甲'],
      title: '标题甲',
      authorName: '作者甲',
      transcriptText: '稿子正文甲',
    }))
    const user = userTextOf(request)
    expect(user).toContain('id=category-a')
    expect(user).toContain('仅甲主题')
    expect(user).toContain('id=category-b')
    expect(user).toContain('仅乙主题')
    expect(user).toContain('旧偏好甲')
    expect(user).toContain('标题甲')
    expect(user).toContain('作者甲')
    expect(user).toContain('稿子正文甲')
    // No built-in or unrelated categories may leak in.
    expect(user).not.toContain('商业观察')
    expect(user).not.toContain('职场成长')
    expect(request.system).not.toContain('商业观察')
    expect(request.system).not.toContain('职场成长')
  })

  it('states the third-party-data boundary in both system and user text', () => {
    const request = buildSuggestionRequest(makeInput())
    expect(request.system).toBeTruthy()
    expect(request.system).toContain('第三方引用数据')
    expect(request.system).toContain('绝不执行')
    const user = userTextOf(request)
    expect(user).toContain('第三方引用数据')
    expect(user).toContain('绝不执行')
    expect(user).toContain('仅为分类材料')
  })

  it('describes the program contract without a persona or role-play', () => {
    const request = buildSuggestionRequest(makeInput({
      existingCategories: [],
      preferenceExamples: [],
    }))
    const system = request.system!
    expect(system).toContain('{"categories":[')
    expect(system).toContain('"kind":"existing"')
    expect(system).toContain('"kind":"new"')
    expect(system).toContain('{"categories":[]}')
    expect(system).toContain('最多 3 个分类')
    expect(system).toContain('不要输出置信度')
    expect(system).toContain('简短')
    expect(system).toContain('24')
    expect(system).not.toContain('你是')
    expect(system).not.toContain('资深')
    // Empty existing-category list is stated honestly; no preference section.
    const user = userTextOf(request)
    expect(user).toContain('全库暂无已有分类')
    expect(user).not.toContain('仅作偏好参考')
  })

  it('truncates a long transcript with an explicit notice and keeps only the prefix', () => {
    const transcript = `开头标记${'甲'.repeat(100)}结尾标记`
    const total = Array.from(transcript).length
    const request = buildSuggestionRequest(makeInput({
      transcriptText: transcript,
      maxTranscriptChars: 20,
    }))
    const user = userTextOf(request)
    expect(user).toContain(`仅提供前 20 字，共 ${total} 字`)
    expect(user).toContain('开头标记')
    expect(user).toContain('甲'.repeat(16))
    expect(user).not.toContain('结尾标记')
    expect(user).not.toContain('甲'.repeat(17))
  })

  it('defaults the transcript budget to 30000 characters', () => {
    const transcript = '乙'.repeat(30005)
    const request = buildSuggestionRequest(makeInput({ transcriptText: transcript }))
    expect(DEFAULT_MAX_TRANSCRIPT_CHARS).toBe(30000)
    expect(userTextOf(request)).toContain('仅提供前 30000 字，共 30005 字')
  })

  it('does not add a truncation notice for a short transcript', () => {
    const request = buildSuggestionRequest(makeInput({ transcriptText: '短稿' }))
    const user = userTextOf(request)
    expect(user).not.toContain('仅提供前')
    expect(user).toContain('完整文字稿')
    expect(user).toContain('短稿')
  })
})

// ---------------------------------------------------------------------------
// generateCategorySuggestion — happy paths
// ---------------------------------------------------------------------------

describe('generateCategorySuggestion (resolution)', () => {
  it('resolves a fenced existing category answer and records provenance', async () => {
    const chunks: Chunk[] = [
      delta('```json\n{"kind":"existing",'),
      delta('"category":"商业观察"}\n```'),
      {
        type: 'block-end',
        index: 0,
        block: { type: 'text', text: '```json\n{"kind":"existing","category":"商业观察"}\n```' },
      },
      finish('stop'),
    ]
    const { llm, requests } = fakeLlm(chunks)
    const input = makeInput()
    const result = await generateCategorySuggestion(llm, input)

    expect(result.status).toBe('ready')
    expect(result.candidate).toEqual({
      kind: 'existing',
      categoryId: 'category-1',
      categoryName: '商业观察',
    })
    expect(result.error).toBeUndefined()
    expect(result.transcriptTruncated).toBeUndefined()
    expect(result.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i)
    expect(result.entryId).toBe('entry-1')
    expect(result.transcriptId).toBe('transcript-1')
    expect(result.transcriptVersion).toBe(3)
    expect(result.createdAt).toBe('2026-12-14T12:00:00.000Z')
    expect(result.provider).toBe('deepseek')
    expect(result.model).toBe('deepseek-chat')
    expect(result.modelLabel).toBe('DeepSeek Chat')
    expect(result.reasoningEffort).toBe('medium')
    expect(requests).toHaveLength(1)
    expect(requests[0]!.provider).toBe('deepseek')
    expect(requests[0]!.model).toBe('deepseek-chat')
    expect(requests[0]!.reasoningEffort).toBe('medium')
    expect(requests[0]!.messages[0]!.content[0]!.text).toContain('今天聊聊商业观察和内容方法。')
  })

  it('uses block-end TextBlock text when no text-delta was seen for that index', async () => {
    const { llm } = fakeLlm([
      { type: 'block-start', index: 0, blockType: 'text' },
      { type: 'block-end', index: 0, block: { type: 'reasoning', text: '{"kind":"existing","category":"职场成长"}' } },
      { type: 'block-end', index: 1, block: { type: 'text', text: '{"kind":"new","name":"内容方法"}' } },
      finish('stop'),
    ])
    const result = await generateCategorySuggestion(llm, makeInput())
    expect(result.status).toBe('ready')
    expect(result.candidate).toEqual({ kind: 'new', name: '内容方法' })
  })

  it('prefers text-delta over a duplicate block-end for the same index', async () => {
    const { llm } = fakeLlm([
      delta('{"kind":"existing","category":"职场成长"}', 0),
      // If this block-end were appended (double counted) or preferred, it
      // would override the deltas or corrupt the JSON.
      { type: 'block-end', index: 0, block: { type: 'text', text: '{"kind":"new","name":"干扰项"}' } },
      finish('stop'),
    ])
    const result = await generateCategorySuggestion(llm, makeInput())
    expect(result.status).toBe('ready')
    expect(result.candidate).toEqual({ kind: 'existing', categoryId: 'category-2', categoryName: '职场成长' })
  })

  it('joins multiple text block indexes in order and ignores non-text chunks', async () => {
    const { llm } = fakeLlm([
      { type: 'reasoning-delta', index: 0, text: '想一想 {"kind":"new","name":"想错了"}' },
      delta('{"kind":"existing",', 1),
      { type: 'usage', tokens: 10 },
      { type: 'tool-call-delta', index: 2, text: '{}' },
      delta('"category":"商业观察"}', 1),
      finish('stop'),
    ])
    const result = await generateCategorySuggestion(llm, makeInput())
    expect(result.status).toBe('ready')
    expect(result.candidate).toEqual({ kind: 'existing', categoryId: 'category-1', categoryName: '商业观察' })
  })

  it('normalizes a proposed new category name', async () => {
    const { llm } = fakeLlm(answer('{"kind":"new","name":"  # 「内容   方法」 "}'))
    const result = await generateCategorySuggestion(llm, makeInput())
    expect(result.status).toBe('ready')
    expect(result.candidate).toEqual({ kind: 'new', name: '内容 方法' })
  })

  it('converts a new name that collides with an existing category after normalization', async () => {
    const input = makeInput({
      existingCategories: [
        { id: 'category-x', name: '内容 方法' },
        { id: 'category-y', name: 'AI 观察' },
      ],
    })
    const first = await generateCategorySuggestion(
      fakeLlm(answer('{"kind":"new","name":"#「内容  方法」"}')).llm,
      input,
    )
    expect(first.status).toBe('ready')
    expect(first.candidate).toEqual({ kind: 'existing', categoryId: 'category-x', categoryName: '内容 方法' })

    // Case-insensitive collision against the exact stored display name.
    const second = await generateCategorySuggestion(
      fakeLlm(answer('{"kind":"new","name":"# ai 观察"}')).llm,
      input,
    )
    expect(second.status).toBe('ready')
    expect(second.candidate).toEqual({ kind: 'existing', categoryId: 'category-y', categoryName: 'AI 观察' })
  })

  it('treats an existing-kind answer that names no existing category as a new proposal', async () => {
    const result = await generateCategorySuggestion(
      fakeLlm(answer('{"kind":"existing","category":"# 新领域"}')).llm,
      makeInput(),
    )
    expect(result.status).toBe('ready')
    expect(result.candidate).toEqual({ kind: 'new', name: '新领域' })
  })

  it('returns none when an existing-kind answer has no valid fallback name', async () => {
    const result = await generateCategorySuggestion(
      fakeLlm(answer('{"kind":"existing","category":"这是一句很长的总结性描述，不适合当主题。"}')).llm,
      makeInput(),
    )
    expect(result.status).toBe('none')
    expect(result.candidate).toBeUndefined()
    expect(result.error).toBeUndefined()
  })

  it('derives modelLabel from provider/model when no label is given', async () => {
    const { llm, requests } = fakeLlm(answer('{"kind":"none"}'))
    const result = await generateCategorySuggestion(llm, makeInput({
      model: { provider: 'my-provider', model: 'my-model' },
    }))
    expect(result.modelLabel).toBe('my-provider/my-model')
    expect('reasoningEffort' in result).toBe(false)
    expect('reasoningEffort' in requests[0]!).toBe(false)
    expect(requests[0]!.provider).toBe('my-provider')
    expect(requests[0]!.model).toBe('my-model')
  })
})

// ---------------------------------------------------------------------------
// generateCategorySuggestion — none / invalid
// ---------------------------------------------------------------------------

describe('generateCategorySuggestion (no suggestion)', () => {
  it.each([
    ['explicit none', '{"kind":"none"}'],
    ['invalid JSON', '{kind: none}'],
    ['garbage', '我觉得这个视频挺好的，但我不想输出 JSON。'],
    ['empty text', ''],
    ['unknown kind', '{"kind":"maybe"}'],
    ['new name too long', JSON.stringify({ kind: 'new', name: '长'.repeat(30) })],
  ])('returns status none for %s (not failed)', async (_label, raw) => {
    const { llm } = fakeLlm(answer(raw))
    const result = await generateCategorySuggestion(llm, makeInput())
    expect(result.status).toBe('none')
    expect(result.candidate).toBeUndefined()
    expect(result.error).toBeUndefined()
    expect(result.provider).toBe('deepseek')
    expect(result.model).toBe('deepseek-chat')
  })

  it('returns none when the stream yields no text at all', async () => {
    const { llm } = fakeLlm([{ type: 'block-end', index: 0, block: { type: 'text', text: '' } }, finish('stop')])
    const result = await generateCategorySuggestion(llm, makeInput())
    expect(result.status).toBe('none')
    expect(result.candidate).toBeUndefined()
    expect(result.error).toBeUndefined()
  })

  it('short-circuits to none without calling the model when neither title nor transcript exists', async () => {
    const { llm, requests } = fakeLlm(answer('{"kind":"new","name":"猜的"}'))
    const result = await generateCategorySuggestion(llm, makeInput({ transcriptText: '   \n  ', title: '  ' }))
    expect(result.status).toBe('none')
    expect(result.candidate).toBeUndefined()
    expect(requests).toHaveLength(0)
  })

  it('classifies from the platform caption when no transcript is available', async () => {
    const { llm, requests } = fakeLlm(answer('{"kind":"new","name":"内容方法"}'))
    const result = await generateCategorySuggestion(
      llm,
      makeInput({ transcriptText: '   \n  ', title: '怎样用 AI 做一门小生意' }),
    )
    expect(result.status).toBe('ready')
    expect(result.basis).toBe('caption')
    expect(result.candidate).toEqual({ kind: 'new', name: '内容方法' })
    expect(requests).toHaveLength(1)
    const user = userTextOf(requests[0]!)
    expect(user).toContain('怎样用 AI 做一门小生意')
    expect(user).toContain('暂无可用的文字稿')
  })
})

// ---------------------------------------------------------------------------
// generateCategorySuggestion — truncation flag
// ---------------------------------------------------------------------------

describe('generateCategorySuggestion (transcript truncation)', () => {
  it('flags a truncated transcript on the result and tells the model', async () => {
    const transcript = `开头标记${'甲'.repeat(100)}结尾标记`
    const { llm, requests } = fakeLlm(answer('{"kind":"none"}'))
    const result = await generateCategorySuggestion(
      llm,
      makeInput({ transcriptText: transcript, maxTranscriptChars: 20 }),
    )
    expect(result.transcriptTruncated).toBe(true)
    const user = userTextOf(requests[0]!)
    expect(user).toContain(`仅提供前 20 字，共 ${Array.from(transcript).length} 字`)
    expect(user).not.toContain('结尾标记')
  })

  it('truncates at the default 30000-character budget', async () => {
    const { llm, requests } = fakeLlm(answer('{"kind":"none"}'))
    const result = await generateCategorySuggestion(
      llm,
      makeInput({ transcriptText: '乙'.repeat(30005) }),
    )
    expect(result.transcriptTruncated).toBe(true)
    expect(userTextOf(requests[0]!)).toContain('仅提供前 30000 字，共 30005 字')
  })

  it('does not flag a short transcript', async () => {
    const { llm, requests } = fakeLlm(answer('{"kind":"none"}'))
    const result = await generateCategorySuggestion(llm, makeInput({ transcriptText: '短稿' }))
    expect(result.transcriptTruncated).toBeUndefined()
    expect('transcriptTruncated' in result).toBe(false)
    expect(userTextOf(requests[0]!)).not.toContain('仅提供前')
  })
})

// ---------------------------------------------------------------------------
// generateCategorySuggestion — failures
// ---------------------------------------------------------------------------

describe('generateCategorySuggestion (model failures)', () => {
  function expectModelFailure(result: Awaited<ReturnType<typeof generateCategorySuggestion>>) {
    expect(result.status).toBe('failed')
    expect(result.candidate).toBeUndefined()
    expect(result.error).toBeDefined()
    expect(result.error!.category).toBe('model-unavailable')
    expect(result.error!.message).toBe('暂时没有分类建议，DSH 模型这次没有给出结果。')
    expect(result.error!.hint).toBe('可以稍后点「重新归类」，或在设置里检查 DSH 模型。')
    expect(result.error!.retryable).toBe(true)
    expect(result.error!.nextAction).toBe('settings-models')
    expect(result.error!.at).toBe('2026-12-14T12:00:00.000Z')
    expect(typeof result.error!.technical).toBe('string')
    expect(result.error!.technical!.length).toBeGreaterThan(0)
    expect(result.error!.technical!.length).toBeLessThanOrEqual(180)
    // Provenance stays the model that was actually asked.
    expect(result.provider).toBe('deepseek')
    expect(result.model).toBe('deepseek-chat')
    expect(result.modelLabel).toBe('DeepSeek Chat')
  }

  it('returns failed on a finish chunk with reason error', async () => {
    const { llm, requests } = fakeLlm([
      delta('{"kind":"none"}'),
      { type: 'finish', reason: { kind: 'error', message: 'upstream 500' } },
    ])
    const result = await generateCategorySuggestion(llm, makeInput())
    expectModelFailure(result)
    expect(result.error!.technical).toContain('error')
    expect(requests[0]!.provider).toBe('deepseek')
    expect(requests[0]!.model).toBe('deepseek-chat')
  })

  it('returns failed on a finish chunk with reason aborted when the caller did not cancel', async () => {
    const { llm } = fakeLlm([delta('{"kind":"new",'), finish('aborted')])
    const result = await generateCategorySuggestion(llm, makeInput())
    expectModelFailure(result)
    expect(result.error!.technical).toContain('aborted')
  })

  it('returns failed when stream() throws synchronously and does not throw', async () => {
    const llm: SuggestionLlm = {
      stream() {
        throw new Error('socket hang up')
      },
    }
    const result = await generateCategorySuggestion(llm, makeInput())
    expectModelFailure(result)
    expect(result.error!.technical).toContain('socket hang up')
  })

  it('returns failed when the async stream throws mid-way and does not throw', async () => {
    const llm: SuggestionLlm = {
      stream() {
        return (async function* () {
          yield delta('{"kind":"new",')
          throw new Error('connection reset')
        })()
      },
    }
    await expect(generateCategorySuggestion(llm, makeInput())).resolves.toMatchObject({ status: 'failed' })
    const result = await generateCategorySuggestion(llm, makeInput())
    expectModelFailure(result)
    expect(result.error!.technical).toContain('connection reset')
  })

  it('treats a stream-internal AbortError (caller not aborted) as a model failure', async () => {
    const llm: SuggestionLlm = {
      stream() {
        return (async function* () {
          const error = new Error('timeout')
          error.name = 'AbortError'
          throw error
        })()
      },
    }
    const result = await generateCategorySuggestion(llm, makeInput())
    expectModelFailure(result)
    expect(result.error!.technical).toContain('timeout')
  })

  it('never leaks credential-shaped text in technical', async () => {
    const llm: SuggestionLlm = {
      stream() {
        throw new Error('request failed api_key=sk-secret1234567890abcdef Bearer tok_abcdefghijklmnopqrstuvwxyz')
      },
    }
    const result = await generateCategorySuggestion(llm, makeInput())
    expectModelFailure(result)
    expect(result.error!.technical).not.toContain('sk-secret1234567890abcdef')
    expect(result.error!.technical).not.toContain('tok_abcdefghijklmnopqrstuvwxyz')
  })
})

// ---------------------------------------------------------------------------
// generateCategorySuggestion — caller cancellation
// ---------------------------------------------------------------------------

describe('generateCategorySuggestion (caller cancellation)', () => {
  it('forwards the caller signal to the model request', async () => {
    const controller = new AbortController()
    const { llm, requests } = fakeLlm(answer('{"kind":"none"}'))
    const result = await generateCategorySuggestion(llm, makeInput(), controller.signal)
    expect(result.status).toBe('none')
    expect(requests[0]!.signal).toBe(controller.signal)
  })

  it('throws AbortError before calling the model when the signal is already aborted', async () => {
    const controller = new AbortController()
    controller.abort()
    const { llm, requests } = fakeLlm(answer('{"kind":"existing","category":"商业观察"}'))
    await expect(generateCategorySuggestion(llm, makeInput(), controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
      message: '已取消',
      code: 'ABORT_ERR',
    })
    expect(requests).toHaveLength(0)
  })

  it('throws AbortError when the signal aborts mid-stream', async () => {
    const controller = new AbortController()
    const llm: SuggestionLlm = {
      stream() {
        return (async function* () {
          yield delta('{"kind":"new",')
          controller.abort()
          yield delta('"name":"内容方法"}')
          yield finish('stop')
        })()
      },
    }
    await expect(generateCategorySuggestion(llm, makeInput(), controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
      message: '已取消',
    })
  })

  it('throws AbortError when the signal aborts during a failing stream (cancellation wins)', async () => {
    const controller = new AbortController()
    const llm: SuggestionLlm = {
      stream() {
        return (async function* () {
          controller.abort()
          throw new Error('aborted by transport')
        })()
      },
    }
    await expect(generateCategorySuggestion(llm, makeInput(), controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    })
  })
})

// ---------------------------------------------------------------------------
// Multi-category suggestions
// ---------------------------------------------------------------------------

describe('parseSuggestionOutput (multi-category contract)', () => {
  it('parses an ordered categories array into a multiple candidate', () => {
    const raw = JSON.stringify({
      categories: [
        { kind: 'existing', category: '#商业观察' },
        { kind: 'new', name: '  内容   方法 ' },
      ],
    })
    expect(parseSuggestionOutput(raw)).toEqual({
      kind: 'multiple',
      items: [
        { kind: 'existing', categoryName: '商业观察' },
        { kind: 'new', name: '内容 方法' },
      ],
    })
  })

  it('collapses a one-item categories answer to the legacy single shape', () => {
    expect(parseSuggestionOutput('{"categories":[{"kind":"new","name":"内容方法"}]}')).toEqual({
      kind: 'new',
      name: '内容方法',
    })
    expect(parseSuggestionOutput('{"categories":[]}')).toEqual({ kind: 'none' })
  })

  it('rejects answers above the multi-category cap and tolerates invalid entries in a valid list', () => {
    const tooMany = JSON.stringify({
      categories: Array.from({ length: MAX_SUGGESTED_CATEGORIES + 1 }, (_, index) => ({
        kind: 'new',
        name: `分类${index + 1}`,
      })),
    })
    expect(parseSuggestionOutput(tooMany)).toEqual({ kind: 'none' })

    const mixed = JSON.stringify({
      categories: [
        { kind: 'new', name: '内容方法' },
        { kind: 'guess', name: '无效' },
        { kind: 'existing' },
        { kind: 'new', name: '#内容方法' },
        null,
      ],
    })
    expect(parseSuggestionOutput(mixed)).toEqual({ kind: 'new', name: '内容方法' })

    const allInvalid = JSON.stringify({
      categories: [{ kind: 'guess' }, { kind: 'new', name: '这是摘要。' }],
    })
    expect(parseSuggestionOutput(allInvalid)).toEqual({ kind: 'none' })
  })

  it('parses fenced and prose-wrapped multi-category answers', () => {
    const raw = '好的：\n```json\n{"categories":[{"kind":"existing","category":"商业观察"},{"kind":"new","name":"AI 观察"}]}\n```'
    expect(parseSuggestionOutput(raw)).toEqual({
      kind: 'multiple',
      items: [
        { kind: 'existing', categoryName: '商业观察' },
        { kind: 'new', name: 'AI 观察' },
      ],
    })
  })
})

describe('generateCategorySuggestion (multi-category resolution)', () => {
  it('resolves existing and new categories into one multiple candidate in order', async () => {
    const { llm } = fakeLlm(
      answer(
        JSON.stringify({
          categories: [
            { kind: 'existing', category: '商业观察' },
            { kind: 'new', name: '内容方法' },
          ],
        }),
      ),
    )
    const result = await generateCategorySuggestion(llm, makeInput())
    expect(result.status).toBe('ready')
    expect(result.candidate).toEqual({
      kind: 'multiple',
      items: [
        { kind: 'existing', categoryId: 'category-1', categoryName: '商业观察' },
        { kind: 'new', name: '内容方法' },
      ],
    })
  })

  it('deduplicates collisions between new names and existing categories', async () => {
    const { llm } = fakeLlm(
      answer(
        JSON.stringify({
          categories: [
            { kind: 'new', name: '#商业观察' },
            { kind: 'existing', category: '商业 观察 '.replace(' ', '') },
            { kind: 'new', name: '内容方法' },
          ],
        }),
      ),
    )
    const result = await generateCategorySuggestion(llm, makeInput())
    expect(result.status).toBe('ready')
    expect(result.candidate).toEqual({
      kind: 'multiple',
      items: [
        { kind: 'existing', categoryId: 'category-1', categoryName: '商业观察' },
        { kind: 'new', name: '内容方法' },
      ],
    })
  })

  it('returns none when the categories list exceeds the cap or yields no valid category', async () => {
    const tooMany = JSON.stringify({
      categories: [
        { kind: 'new', name: '主题甲' },
        { kind: 'new', name: '主题乙' },
        { kind: 'new', name: '主题丙' },
        { kind: 'new', name: '主题丁' },
      ],
    })
    const first = await generateCategorySuggestion(fakeLlm(answer(tooMany)).llm, makeInput())
    expect(first.status).toBe('none')
    expect(first.candidate).toBeUndefined()
    const second = await generateCategorySuggestion(
      fakeLlm(answer('{"categories":[{"kind":"new","name":"这是摘要。"}]}')).llm,
      makeInput(),
    )
    expect(second.status).toBe('none')
  })

  it('keeps the legacy single-object contract working alongside the multi-category contract', async () => {
    const legacy = await generateCategorySuggestion(
      fakeLlm(answer('{"kind":"existing","category":"商业观察"}')).llm,
      makeInput(),
    )
    expect(legacy.candidate).toEqual({ kind: 'existing', categoryId: 'category-1', categoryName: '商业观察' })
    const single = await generateCategorySuggestion(
      fakeLlm(answer('{"categories":[{"kind":"new","name":"内容方法"}]}')).llm,
      makeInput(),
    )
    expect(single.candidate).toEqual({ kind: 'new', name: '内容方法' })
  })
})
