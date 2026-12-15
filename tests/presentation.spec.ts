import { describe, expect, it } from 'vitest'
import {
  EMPTY_TITLE,
  MAX_HEADLINE_CHARS,
  activePresentation,
  cleanCaptionForHeadline,
  displayHeadline,
  fallbackHeadline,
  needsPresentation,
  textLength,
  titleFingerprint,
} from '../src/presentation.js'
import {
  buildPresentationRequest,
  generatePresentation,
  parsePresentationOutput,
  type PresentationGenerateOptions,
  type PresentationInput,
  type PresentationLlm,
} from '../src/present.js'
import type { EntryPresentation } from '../src/types.js'

const LONG_CAPTION =
  '如何搭建 AI 一人公司 上一条讲了 AI 一人公司能干什么，这条讲它是怎么做出来的，分三块。一、怎么做的：就调整了两处。上下文，从给 AI 一个知识库，变成让它读我的全部信息；思路，从我用 AI 干活，变成我雇 AI 干活。 #AI一人公司 #AI员工 #Claude #工作流'

function makePresentation(overrides: Partial<EntryPresentation> = {}): EntryPresentation {
  return {
    id: 'pres_1',
    entryId: 'entry-1',
    sourceFingerprint: titleFingerprint(LONG_CAPTION),
    status: 'ready',
    createdAt: '2026-12-15T12:00:00.000Z',
    headline: '如何搭建 AI 一人公司',
    summary: '作者讲自己把上下文扩到全部信息、把做事方式改成雇 AI 跑工作流。',
    provider: 'dsh',
    model: 'dsh-default',
    modelLabel: 'DSH 默认测试模型',
    generatedAt: '2026-12-15T12:00:08.000Z',
    ...overrides,
  }
}

function makeInput(overrides: Partial<PresentationInput> = {}): PresentationInput {
  return {
    entryId: 'entry-1',
    caption: LONG_CAPTION,
    authorName: '中本葱',
    model: {
      provider: 'dsh',
      model: 'dsh-default',
      label: 'DSH 默认测试模型',
    },
    now: '2026-12-15T12:00:00.000Z',
    maxCaptionChars: 4000,
    ...overrides,
  }
}

function streamOf(chunks: Iterable<unknown>): AsyncIterable<unknown> {
  return (async function* () {
    for (const chunk of chunks) yield chunk
  })()
}

function fakeLlm(chunks: unknown[]): { llm: PresentationLlm; requests: PresentationGenerateOptions[] } {
  const requests: PresentationGenerateOptions[] = []
  return {
    llm: {
      stream(options) {
        requests.push(options)
        return streamOf(chunks)
      },
    },
    requests,
  }
}

const validAnswer = JSON.stringify({
  headline: '如何搭建 AI 一人公司',
  summary: '作者讲自己把上下文扩到全部信息、把做事方式改成雇 AI 跑工作流。',
})

describe('caption presentation helpers', () => {
  it('uses the first natural clause as the deterministic fallback headline', () => {
    expect(cleanCaptionForHeadline(LONG_CAPTION)).not.toContain('#')
    expect(fallbackHeadline(LONG_CAPTION)).toBe('如何搭建 AI 一人公司')
    expect(textLength(fallbackHeadline(LONG_CAPTION))).toBeLessThanOrEqual(MAX_HEADLINE_CHARS)
  })

  it('strips hashtags, mentions and URLs without touching the raw caption', () => {
    const raw = '值得收藏的标题 https://example.test/x @朋友 #干货 #AI工具'
    expect(cleanCaptionForHeadline(raw)).toBe('值得收藏的标题')
    expect(fallbackHeadline(raw)).toBe('值得收藏的标题')
    expect(raw).toContain('#AI工具')
  })

  it('returns a bounded ellipsis fallback for a long caption without punctuation', () => {
    const headline = fallbackHeadline('没有标点而且非常非常长的一段标题文字用来看看规则会怎么截断这个标题')
    expect(headline.endsWith('…')).toBe(true)
    expect(textLength(headline)).toBeLessThanOrEqual(MAX_HEADLINE_CHARS)
  })

  it('falls back to the empty-title placeholder', () => {
    expect(fallbackHeadline('')).toBe(EMPTY_TITLE)
    expect(fallbackHeadline(undefined)).toBe(EMPTY_TITLE)
    expect(fallbackHeadline(' #only #hashtags ')).toBe(EMPTY_TITLE)
  })

  it('triggers AI only when the cleaned caption is long', () => {
    expect(needsPresentation('一条很短的标题')).toBe(false)
    expect(needsPresentation('一条很短的标题 #这串话题标签很长很长很长很长很长很长很长很长')).toBe(false)
    expect(needsPresentation(LONG_CAPTION)).toBe(true)
  })

  it('fingerprints the exact raw caption and detects edits', () => {
    expect(titleFingerprint(LONG_CAPTION)).toBe(titleFingerprint(LONG_CAPTION))
    expect(titleFingerprint(LONG_CAPTION)).not.toBe(titleFingerprint(`${LONG_CAPTION}！`))
  })

  it('uses AI text only while it is ready and belongs to the current caption', () => {
    const entry = { title: LONG_CAPTION, presentation: makePresentation() }
    expect(activePresentation(entry)?.headline).toBe('如何搭建 AI 一人公司')
    expect(displayHeadline(entry)).toBe('如何搭建 AI 一人公司')
    const changed = { ...entry, title: `${LONG_CAPTION}（更新）` }
    expect(activePresentation(changed)).toBeUndefined()
    expect(displayHeadline(changed)).toBe(fallbackHeadline(changed.title))
    expect(activePresentation({ ...entry, presentation: makePresentation({ status: 'generating' }) })).toBeUndefined()
    expect(activePresentation({ ...entry, presentation: makePresentation({ status: 'failed' }) })).toBeUndefined()
  })
})

describe('presentation output parsing', () => {
  it('accepts a fenced JSON answer and normalizes quotes and whitespace', () => {
    const raw = '```json\n{"headline":"「如何搭建 AI 一人公司。」","summary":" 作者  讲了怎么搭建。 "}\n```'
    expect(parsePresentationOutput(raw)).toEqual({
      headline: '如何搭建 AI 一人公司',
      summary: '作者 讲了怎么搭建。',
    })
  })

  it.each([
    ['not json', '完全不是 JSON'],
    ['missing summary', '{"headline":"一个标题"}'],
    ['too long headline', JSON.stringify({ headline: '一'.repeat(MAX_HEADLINE_CHARS + 1), summary: '这是一个长度足够但无关的摘要文本。' })],
    ['hashtag headline', JSON.stringify({ headline: '如何搭建 #AI公司', summary: '这是一个长度足够但无关的摘要文本。' })],
    ['too long summary', JSON.stringify({ headline: '如何搭建 AI 公司', summary: '长'.repeat(121) })],
    ['empty fields', JSON.stringify({ headline: '', summary: '' })],
  ])('rejects %s', (_name, raw) => {
    expect(parsePresentationOutput(raw)).toBeNull()
  })
})

describe('presentation request and generation', () => {
  it('builds a strict prompt that quotes the caption as data', () => {
    const request = buildPresentationRequest(makeInput())
    expect(request.system).toContain('只输出一个 JSON 对象')
    expect(request.system).toContain('headline')
    const text = request.messages[0]!.content[0]!.text
    expect(text).toContain(LONG_CAPTION)
    expect(text).toContain('<caption>')
    expect(text).toContain('安全边界')
    expect(request.provider).toBe('dsh')
    expect(request.model).toBe('dsh-default')
  })

  it('truncates an oversized caption and records it honestly', async () => {
    const { llm, requests } = fakeLlm([
      { type: 'text-delta', index: 0, text: validAnswer },
      { type: 'finish', reason: { kind: 'stop' } },
    ])
    const result = await generatePresentation(llm, makeInput({ maxCaptionChars: 40 }))
    expect(result.status).toBe('ready')
    expect(result.sourceTruncated).toBe(true)
    expect(requests[0]!.messages[0]!.content[0]!.text).toContain('仅提供前 40 字')
    expect(requests[0]!.messages[0]!.content[0]!.text).not.toContain('变成我雇 AI 干活')
  })

  it('returns a ready record with provenance for a valid streamed answer', async () => {
    const { llm, requests } = fakeLlm([
      { type: 'text-delta', index: 0, text: '{"headline":' },
      { type: 'text-delta', index: 0, text: '"如何搭建 AI 一人公司","summary":"作者讲自己把上下文扩到全部信息、把做事方式改成雇 AI 跑工作流。"}' },
      { type: 'finish', reason: { kind: 'stop' } },
    ])
    const result = await generatePresentation(llm, makeInput())
    expect(result.status).toBe('ready')
    expect(result.headline).toBe('如何搭建 AI 一人公司')
    expect(result.summary).toContain('作者讲自己')
    expect(result.entryId).toBe('entry-1')
    expect(result.sourceFingerprint).toBe(titleFingerprint(LONG_CAPTION))
    expect(result.provider).toBe('dsh')
    expect(result.model).toBe('dsh-default')
    expect(result.generatedAt).toBe('2026-12-15T12:00:00.000Z')
    expect(requests).toHaveLength(1)
  })

  it('resolves to a retryable failed record when the model stream throws', async () => {
    const llm: PresentationLlm = {
      stream() {
        return (async function* () {
          yield { type: 'text-delta', index: 0, text: '{' }
          throw new Error('model unavailable (fake)')
        })()
      },
    }
    const result = await generatePresentation(llm, makeInput())
    expect(result.status).toBe('failed')
    expect(result.headline).toBeUndefined()
    expect(result.error?.retryable).toBe(true)
    expect(result.error?.nextAction).toBe('settings-models')
    expect(result.error?.message).toContain('暂时没能提炼')
  })

  it('fails cleanly on malformed model output', async () => {
    const { llm } = fakeLlm([
      { type: 'text-delta', index: 0, text: '好的，这是摘要：……' },
      { type: 'finish', reason: { kind: 'stop' } },
    ])
    const result = await generatePresentation(llm, makeInput())
    expect(result.status).toBe('failed')
    expect(result.error?.message).toContain('没有返回可用的短标题与摘要')
  })
})
