import { describe, expect, it } from 'vitest'
import {
  HOTWORD_MAX_SUPER,
  HOTWORD_MAX_TOTAL,
  buildHotwordLlmUserMessage,
  buildHotwordPlan,
  extractTrustedTerms,
  generateHotwordExpansions,
  mergeTrustedTermsIntoVocabulary,
  normalizeHotwordTerm,
  pruneVocabulary,
  recordHotwordOutcomes,
  transcriptContainsHotword,
} from '../src/hotwords.js'
import type { AsrVocabularyTerm } from '../src/types.js'
import type { SuggestionLlm } from '../src/suggest.js'

const NOW = '2026-12-18T00:00:00.000Z'

function makeLlm(yieldValue: () => AsyncIterable<unknown>): SuggestionLlm {
  return { stream: () => yieldValue() }
}

async function* fromArray(chunks: unknown[]): AsyncIterable<unknown> {
  for (const chunk of chunks) yield chunk
}

describe('trusted-text hotword extraction and normalization', () => {
  it('extracts title, caption hashtags, author, note and Latin tokens', () => {
    const terms = extractTrustedTerms({
      title: '用 DeepSeek 和 LangChain 做 RAG 实战 #AI #大模型',
      captionTags: ['#DeepSeek', '#大模型'],
      authorName: '硅基流动',
      note: '重点看 MCP 与 Qwen3-8B 的配置。',
      creatorId: 'creator-1',
    })
    const byNorm = new Map(terms.map((item) => [item.normalized, item]))
    for (const expected of ['DeepSeek', 'LangChain', 'RAG', 'AI', '大模型', '硅基流动', 'MCP', 'Qwen3-8B']) {
      expect(byNorm.has(expected.toLowerCase())).toBe(true)
    }
    expect(byNorm.get('deepseek')?.source).toBe('hashtag')
    expect(byNorm.get('silicon')?.source).toBeUndefined()
    expect(byNorm.get('硅基流动')?.source).toBe('author')
  })

  it('enforces Tencent hotword limits and normalizes edge cases', () => {
    expect(normalizeHotwordTerm('  #DeepSeek，')).toEqual({ term: 'DeepSeek', normalized: 'deepseek' })
    expect(normalizeHotwordTerm('「检索增强生成」')).toEqual({ term: '检索增强生成', normalized: '检索增强生成' })
    expect(normalizeHotwordTerm('ＡＩ')).toEqual({ term: 'AI', normalized: 'ai' })
    expect(normalizeHotwordTerm('C#')).toEqual({ term: 'C#', normalized: 'c#' })
    expect(normalizeHotwordTerm('bad|pipe')).toBeUndefined()
    expect(normalizeHotwordTerm('bad,comma')).toBeUndefined()
    expect(normalizeHotwordTerm('line\nbreak')).toBeUndefined()
    expect(normalizeHotwordTerm('x')).toBeUndefined()
    expect(normalizeHotwordTerm('12345')).toBeUndefined()
    expect(normalizeHotwordTerm('这是一个超过十个汉字的非常长术语')).toBeUndefined()
    expect(normalizeHotwordTerm('a'.repeat(31))).toBeUndefined()
    expect(normalizeHotwordTerm('the')).toBeUndefined() // generic Latin stopword
    expect(normalizeHotwordTerm('我们')).toBeUndefined()
    expect(normalizeHotwordTerm(42)).toBeUndefined()
  })
})

describe('automatic hotword plan', () => {
  it('prioritizes this entry metadata, caps super hotwords at three and never uses weight 100', () => {
    const { plan, trusted } = buildHotwordPlan({
      trusted: {
        title: 'DeepSeek 与 RAG 实战 #AI #大模型',
        captionTags: ['#DeepSeek'],
        authorName: '硅基流动',
        note: 'LangChain 与 MCP 入门',
        creatorId: 'creator-1',
      },
      creatorHistory: [],
      vocabulary: [],
      llmTerms: [],
    })
    expect(plan.generatedBy).toBe('rules')
    expect(trusted.length).toBeGreaterThan(0)
    const byTerm = new Map(plan.terms.map((item) => [item.term, item]))
    for (const term of ['DeepSeek', 'RAG', 'AI', '大模型', '硅基流动', 'LangChain', 'MCP']) {
      expect(byTerm.has(term)).toBe(true)
    }
    expect(byTerm.get('DeepSeek')?.source).toBe('metadata')
    expect(byTerm.get('DeepSeek')?.weight).toBeGreaterThanOrEqual(10)
    const supers = plan.terms.filter((item) => item.weight === 11)
    expect(supers.length).toBeGreaterThan(0)
    expect(supers.length).toBeLessThanOrEqual(HOTWORD_MAX_SUPER)
    expect(plan.terms.every((item) => item.source === 'metadata')).toBe(true)
    expect(plan.terms.every((item) => item.weight >= 2 && item.weight <= 11)).toBe(true)
    expect(plan.terms.some((item) => item.weight === 100)).toBe(false)
    expect(plan.terms.length).toBeLessThanOrEqual(HOTWORD_MAX_TOTAL)
  })

  it('adds validated LLM-only terms with weight at most 7 and marks the plan as rules+llm', () => {
    const { plan } = buildHotwordPlan({
      trusted: { title: '今天聊点新鲜事', creatorId: 'creator-1' },
      creatorHistory: [],
      vocabulary: [],
      llmTerms: [
        { term: '检索增强生成', confidence: 1 },
        { term: 'LangChain', confidence: 0.9 },
        { term: 'bad|pipe', confidence: 1 },
        { term: '', confidence: 1 },
        { term: '幻觉编造的超长词条超过十个汉字啊啊啊', confidence: 1 },
      ],
    })
    expect(plan.generatedBy).toBe('rules+llm')
    const llmTerms = plan.terms.filter((item) => item.source === 'llm')
    expect(llmTerms.map((item) => item.term).sort()).toEqual(['LangChain', '检索增强生成'].sort())
    expect(llmTerms.every((item) => item.weight <= 7)).toBe(true)
    expect(plan.terms.some((item) => item.term === 'bad|pipe')).toBe(false)
  })

  it('uses terms repeated across the same creator history but ignores one-off history terms', () => {
    const { plan } = buildHotwordPlan({
      trusted: { title: '这条视频聊点别的', creatorId: 'creator-1' },
      creatorHistory: [
        { title: 'DeepSeek 入门教程' },
        { title: 'DeepSeek 进阶玩法' },
        { title: 'LangChain 单次提到' },
      ],
      vocabulary: [],
    })
    const byTerm = new Map(plan.terms.map((item) => [item.term, item]))
    expect(byTerm.get('DeepSeek')?.source).toBe('creator')
    expect(byTerm.get('DeepSeek')?.weight).toBeGreaterThanOrEqual(6)
    expect(byTerm.has('LangChain')).toBe(false)
  })

  it('uses creator-linked vocabulary terms from older history but not unrelated global terms', () => {
    const vocab: AsrVocabularyTerm[] = [
      {
        term: 'MCP',
        normalized: 'mcp',
        sources: ['title'],
        seenCount: 2,
        creatorIds: ['creator-1'],
        injected: 0,
        hits: 0,
        firstSeenAt: NOW,
        lastSeenAt: NOW,
      },
      {
        term: 'Kubernetes',
        normalized: 'kubernetes',
        sources: ['title'],
        seenCount: 9,
        creatorIds: ['someone-else'],
        injected: 0,
        hits: 0,
        firstSeenAt: NOW,
        lastSeenAt: NOW,
      },
    ]
    const { plan } = buildHotwordPlan({
      trusted: { title: '这条视频聊点别的', creatorId: 'creator-1' },
      creatorHistory: [],
      vocabulary: vocab,
    })
    const byTerm = new Map(plan.terms.map((item) => [item.term, item]))
    expect(byTerm.get('MCP')?.source).toBe('library')
    expect(byTerm.has('Kubernetes')).toBe(false)
  })

  it('enforces the metadata bucket cap and stays deterministic', () => {
    const captionTags = Array.from({ length: 60 }, (_, index) => `term${String(index).padStart(2, '0')}`)
    const input = {
      trusted: { title: '', captionTags, creatorId: 'creator-1' },
      creatorHistory: [],
      vocabulary: [],
    }
    const first = buildHotwordPlan(input)
    const second = buildHotwordPlan(input)
    expect(first.plan).toEqual(second.plan)
    expect(first.plan.terms.length).toBe(24)
    expect(first.plan.terms.every((item) => item.source === 'metadata')).toBe(true)
    expect(first.plan.terms.filter((item) => item.weight === 11).length).toBeLessThanOrEqual(HOTWORD_MAX_SUPER)
  })

  it('boosts a term with a strong historical hit rate', () => {
    const base: AsrVocabularyTerm = {
      term: 'DeepSeek',
      normalized: 'deepseek',
      sources: ['title'],
      seenCount: 4,
      injected: 4,
      hits: 0,
      firstSeenAt: NOW,
      lastSeenAt: NOW,
    }
    const withHighHits = buildHotwordPlan({
      trusted: { title: 'DeepSeek 实战', creatorId: 'c1' },
      vocabulary: [{ ...base, hits: 4 }],
    })
    const withZeroHits = buildHotwordPlan({
      trusted: { title: 'DeepSeek 实战', creatorId: 'c1' },
      vocabulary: [base],
    })
    const high = withHighHits.plan.terms.find((item) => item.term === 'DeepSeek')!
    const zero = withZeroHits.plan.terms.find((item) => item.term === 'DeepSeek')!
    expect(high.weight).toBeGreaterThanOrEqual(zero.weight)
    expect(high.weight).toBeLessThanOrEqual(11)
  })
})

describe('vocabulary memory and automatic learning', () => {
  it('merges trusted terms, accumulates creator history, and records hits without anchoring to transcript unknowns', () => {
    const extracted = extractTrustedTerms({
      title: 'DeepSeek 与 RAG 实战 #AI',
      captionTags: ['#DeepSeek'],
      authorName: '博主甲',
      creatorId: 'c1',
    })
    let vocab = mergeTrustedTermsIntoVocabulary([], extracted, { now: NOW, creatorId: 'c1' })
    const deep = vocab.find((item) => item.normalized === 'deepseek')!
    expect(deep.term).toBe('DeepSeek')
    expect(deep.seenCount).toBe(1)
    expect(deep.creatorIds).toEqual(['c1'])

    vocab = mergeTrustedTermsIntoVocabulary(vocab, extracted, {
      now: '2026-12-19T00:00:00.000Z',
      creatorId: 'c2',
    })
    const seen = vocab.find((item) => item.normalized === 'deepseek')!
    expect(seen.seenCount).toBe(2)
    expect(seen.creatorIds).toEqual(['c1', 'c2'])
    expect(seen.lastSeenAt).toBe('2026-12-19T00:00:00.000Z')

    vocab = recordHotwordOutcomes(
      vocab,
      [
        { term: 'DeepSeek', weight: 11, source: 'metadata' },
        { term: 'AI', weight: 10, source: 'metadata' },
      ],
      '我们用了 DeepSeek，也聊了 email 和 DeepSeek 的新功能。',
      { now: '2026-12-20T00:00:00.000Z', creatorId: 'c1' },
    )
    const afterDeep = vocab.find((item) => item.normalized === 'deepseek')!
    const afterAi = vocab.find((item) => item.normalized === 'ai')!
    expect(afterDeep.injected).toBe(1)
    expect(afterDeep.hits).toBe(1)
    expect(afterAi.injected).toBe(1)
    expect(afterAi.hits).toBe(0) // "email" must not count as a hit for "AI"
    expect(vocab.some((item) => item.normalized === 'email' || item.term === 'email')).toBe(false)
  })

  it('matches Chinese terms ignoring whitespace and ASCII terms on word boundaries', () => {
    expect(transcriptContainsHotword('我们做的是深度 学习 框架', '深度学习')).toBe(true)
    expect(transcriptContainsHotword('deepseek is great', 'DeepSeek')).toBe(true)
    expect(transcriptContainsHotword('we send an email', 'AI')).toBe(false)
    expect(transcriptContainsHotword('C++ and C# are different', 'C#')).toBe(true)
    expect(transcriptContainsHotword('', 'DeepSeek')).toBe(false)
  })

  it('records a planned term even if it was not in the vocabulary yet, and adds no transcript-only words', () => {
    const vocab = recordHotwordOutcomes([], [{ term: '乙女游戏', weight: 5, source: 'llm' }], '这是一款乙女游戏。新出现的词。', {
      now: NOW,
    })
    expect(vocab).toHaveLength(1)
    expect(vocab[0]).toMatchObject({ term: '乙女游戏', injected: 1, hits: 1 })
  })

  it('prunes stale low-use terms while keeping injected terms and honoring the size cap', () => {
    const old = '2024-01-01T00:00:00.000Z'
    const terms: AsrVocabularyTerm[] = [
      {
        term: 'OldTerm',
        normalized: 'oldterm',
        sources: ['title'],
        seenCount: 1,
        injected: 0,
        hits: 0,
        firstSeenAt: old,
        lastSeenAt: old,
      },
      {
        term: 'InjectedOld',
        normalized: 'injectedold',
        sources: ['title'],
        seenCount: 1,
        injected: 2,
        hits: 0,
        firstSeenAt: old,
        lastSeenAt: old,
      },
    ]
    const pruned = pruneVocabulary(terms, NOW)
    expect(pruned.map((item) => item.term)).toEqual(['InjectedOld'])

    const capped = pruneVocabulary(
      [
        { ...terms[1]!, term: 'Older', normalized: 'older', lastSeenAt: '2026-01-01T00:00:00.000Z' },
        { ...terms[1]!, term: 'Newer', normalized: 'newer', lastSeenAt: '2026-12-01T00:00:00.000Z' },
      ],
      NOW,
      1,
    )
    expect(capped.map((item) => item.term)).toEqual(['Newer'])
  })
})

describe('optional LLM hotword expansion', () => {
  const model = { provider: 'test-provider', model: 'test-model' }

  it('parses a fenced JSON array, clamps confidence and drops invalid entries', async () => {
    const llm = makeLlm(() =>
      fromArray([
        { type: 'text-delta', index: 0, text: '```json\n[{"term":"DeepSeek",' },
        { type: 'text-delta', index: 0, text: '"confidence":1.4},{"term":"RAG","confidence":-0.2},{"term":"","confidence":0.5}]\n```' },
        { type: 'finish', reason: { kind: 'stop' } },
      ]),
    )
    const result = await generateHotwordExpansions(llm, model, {
      title: 'DeepSeek 与 RAG 实战',
      deterministicTerms: ['DeepSeek', 'RAG'],
      creatorTitles: ['上一条标题'],
    })
    expect(result).toEqual([
      { term: 'DeepSeek', confidence: 1 },
      { term: 'RAG', confidence: 0 },
    ])
  })

  it('always resolves to an empty list on invalid output, stream errors or aborts', async () => {
    const invalid = makeLlm(() => fromArray([{ type: 'text-delta', index: 0, text: 'not json' }]))
    expect(await generateHotwordExpansions(invalid, model, { title: 't', deterministicTerms: [], creatorTitles: [] })).toEqual([])

    const throwing = makeLlm(async function* () {
      throw new Error('model down')
    })
    expect(await generateHotwordExpansions(throwing, model, { title: 't', deterministicTerms: [], creatorTitles: [] })).toEqual([])

    const errored = makeLlm(() =>
      fromArray([
        { type: 'text-delta', index: 0, text: '[{"term":"DeepSeek","confidence":1}]' },
        { type: 'finish', reason: { kind: 'error' } },
      ]),
    )
    expect(await generateHotwordExpansions(errored, model, { title: 't', deterministicTerms: [], creatorTitles: [] })).toEqual([])

    const aborted = new AbortController()
    aborted.abort()
    const ok = makeLlm(() => fromArray([{ type: 'text-delta', index: 0, text: '[{"term":"RAG","confidence":1}]' }]))
    expect(
      await generateHotwordExpansions(ok, model, { title: 't', deterministicTerms: [], creatorTitles: [] }, aborted.signal),
    ).toEqual([])
  })

  it('builds a bounded user message with trusted text delimiters', () => {
    const text = buildHotwordLlmUserMessage({
      title: 'x'.repeat(2000),
      authorName: '作者',
      deterministicTerms: ['DeepSeek', 'RAG'],
      creatorTitles: ['标题一', '标题二'],
    })
    expect(text.length).toBeLessThan(2000)
    expect(text).toContain('<title>')
    expect(text).toContain('<existing_terms>')
    expect(text).toContain('<recent_titles>')
    expect(text).toContain('DeepSeek、RAG')
  })
})
