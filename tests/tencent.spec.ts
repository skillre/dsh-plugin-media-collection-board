import { describe, expect, it } from 'vitest'
import { IngestError } from '../src/ingest/errors.js'
import {
  TENCENT_ASR_ENDPOINT,
  formatTencentHotwordList,
  parseTencentCredential,
  probeTencentCredential,
  tc3Authorization,
  tencentSignedHeaders,
  transcribeTencent,
} from '../src/ingest/tencent.js'
import type { TranscriptionProviderConfig } from '../src/types.js'

const CRED = { secretId: 'AKIDtest', secretKey: 'super-secret-key' }
const PROVIDER: Pick<TranscriptionProviderConfig, 'id' | 'label' | 'baseUrl' | 'model' | 'timeoutMs'> = {
  id: 'tencent-cloud-asr',
  label: '腾讯云录音文件识别',
  baseUrl: TENCENT_ASR_ENDPOINT,
  model: '16k_zh',
  timeoutMs: 60_000,
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

type CapturedCall = { url: string; headers: Record<string, string>; body: Record<string, unknown> }

function scriptedFetch(
  handler: (action: string, body: Record<string, unknown>, call: CapturedCall, index: number) => { body: unknown; status?: number },
): { fetchImpl: typeof fetch; calls: CapturedCall[] } {
  const calls: CapturedCall[] = []
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    const rawHeaders = (init?.headers ?? {}) as Record<string, string>
    const headers: Record<string, string> = {}
    for (const [key, value] of Object.entries(rawHeaders)) headers[key.toLowerCase()] = String(value)
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {}
    const call: CapturedCall = { url, headers, body }
    calls.push(call)
    const action = headers['x-tc-action'] ?? ''
    const result = handler(action, body, call, calls.length - 1)
    return jsonResponse(result.body, result.status ?? 200)
  }) as typeof fetch
  return { fetchImpl, calls }
}

function fakeClock(): { nowImpl: () => number; sleepImpl: (ms: number) => Promise<void>; elapsed: () => number } {
  let clock = 0
  return {
    nowImpl: () => clock,
    sleepImpl: async (ms: number) => {
      clock += ms
    },
    elapsed: () => clock,
  }
}

describe('Tencent credential parsing', () => {
  it('parses the JSON bundle and rejects malformed or partial credentials', () => {
    expect(parseTencentCredential(JSON.stringify(CRED))).toEqual(CRED)
    expect(parseTencentCredential('  ')).toBeUndefined()
    expect(parseTencentCredential('plain-api-key')).toBeUndefined()
    expect(parseTencentCredential(JSON.stringify({ secretId: 'only' }))).toBeUndefined()
    expect(parseTencentCredential(JSON.stringify({ secretId: ' a ', secretKey: ' b ' }))).toEqual({
      secretId: 'a',
      secretKey: 'b',
    })
    expect(parseTencentCredential('[]')).toBeUndefined()
  })
})

describe('TC3-HMAC-SHA256 signing', () => {
  it('matches a fixed deterministic authorization vector', () => {
    const auth = tc3Authorization({
      secretId: 'AKIDtest',
      secretKey: 'secret',
      host: 'asr.tencentcloudapi.com',
      action: 'CreateRecTask',
      payload: '{"EngineModelType":"16k_zh"}',
      timestamp: 1700000000,
    })
    expect(auth).toBe(
      'TC3-HMAC-SHA256 Credential=AKIDtest/2023-11-14/asr/tc3_request, SignedHeaders=content-type;host, Signature=3334cc0dd3553c38b5fd0bdcf94bbd2d325fa67823a74aa0dda5fba7d9a6e7f9',
    )
    expect(auth).not.toContain('secret')
  })

  it('builds the required signed headers without leaking the secret key', () => {
    const headers = tencentSignedHeaders({
      credential: CRED,
      action: 'DescribeTaskStatus',
      payload: '{"TaskId":1}',
      timestamp: 1700000000,
    })
    expect(headers['X-TC-Action']).toBe('DescribeTaskStatus')
    expect(headers['X-TC-Version']).toBe('2019-06-14')
    expect(headers['X-TC-Timestamp']).toBe('1700000000')
    expect(headers['Host']).toBe('asr.tencentcloudapi.com')
    expect(headers['Authorization']).toMatch(/^TC3-HMAC-SHA256 Credential=AKIDtest\/2023-11-14\/asr\/tc3_request, SignedHeaders=content-type;host, Signature=[0-9a-f]{64}$/)
    expect(headers['Authorization']).not.toContain('super-secret-key')
  })
})

describe('automatic hotword list formatting', () => {
  it('formats weights, clamps, dedupes and enforces Tencent temporary-list limits', () => {
    const list = formatTencentHotwordList([
      { term: 'DeepSeek', weight: 11 },
      { term: 'deepseek', weight: 5 },
      { term: 'RAG', weight: 8.4 },
      { term: '检索增强生成', weight: 6 },
      { term: 'bad|pipe', weight: 9 },
      { term: 'bad,comma', weight: 9 },
      { term: 'x', weight: 9 },
      { term: '12345', weight: 7 },
      { term: '这是一个超过十个汉字的非常长术语', weight: 7 },
      { term: 'a'.repeat(31), weight: 7 },
      { term: 'Clamped', weight: 250 },
      { term: 'Low', weight: 0 },
    ])
    expect(list).toBe('DeepSeek|11,RAG|8,检索增强生成|6,Clamped|11,Low|1')
  })

  it('caps the list at 128 entries and omits empty lists', () => {
    const many = Array.from({ length: 140 }, (_, index) => ({ term: `term${index}`, weight: 5 }))
    const formatted = formatTencentHotwordList(many)
    expect(formatted).toBeDefined()
    expect(formatted!.split(',').length).toBe(128)
    expect(formatTencentHotwordList([])).toBeUndefined()
    expect(formatTencentHotwordList(undefined)).toBeUndefined()
  })
})

describe('Tencent recording-file transcription', () => {
  const audio = { data: Buffer.from('fake-mp3-bytes'), filename: 'segment_000.mp3', mimeType: 'audio/mpeg' }

  it('creates a free-tier task, sends hotwords and polls until success', async () => {
    const pollStates = [
      { Response: { RequestId: 'r1', Data: { TaskId: 42, Status: 0, StatusStr: 'waiting' } } },
      { Response: { RequestId: 'r2', Data: { TaskId: 42, Status: 1, StatusStr: 'doing' } } },
      {
        Response: {
          RequestId: 'r3',
          Data: {
            TaskId: 42,
            Status: 2,
            StatusStr: 'success',
            AudioDuration: 298.5,
            ResultDetail: [{ FinalSentence: '第一句 DeepSeek。' }, { FinalSentence: '第二句 RAG。' }],
          },
        },
      },
    ]
    let pollIndex = 0
    const { fetchImpl, calls } = scriptedFetch((action, body) => {
      if (action === 'CreateRecTask') return { body: { Response: { RequestId: 'c0', Data: { TaskId: 42 } } } }
      if (action === 'DescribeTaskStatus') {
        expect(body['TaskId']).toBe(42)
        return { body: pollStates[Math.min(pollIndex++, pollStates.length - 1)]! }
      }
      throw new Error(`unexpected action ${action}`)
    })
    const clock = fakeClock()
    const result = await transcribeTencent({
      provider: PROVIDER,
      credential: CRED,
      audio,
      hotwords: [
        { term: 'DeepSeek', weight: 11 },
        { term: 'RAG', weight: 9 },
      ],
      fetchImpl,
      sleepImpl: clock.sleepImpl,
      nowImpl: clock.nowImpl,
    })
    expect(result).toMatchObject({
      text: '第一句 DeepSeek。\n第二句 RAG。',
      providerId: 'tencent-cloud-asr',
      providerLabel: '腾讯云录音文件识别',
      model: '16k_zh',
      audioSeconds: 298.5,
    })
    expect(clock.elapsed()).toBeGreaterThan(0)

    const create = calls[0]!
    expect(create.url).toBe(TENCENT_ASR_ENDPOINT)
    expect(create.headers['x-tc-action']).toBe('CreateRecTask')
    expect(create.headers['authorization']).toMatch(/^TC3-HMAC-SHA256 /)
    expect(create.headers['authorization']).not.toContain(CRED.secretKey)
    expect(create.body).toMatchObject({
      EngineModelType: '16k_zh',
      ChannelNum: 1,
      ResTextFormat: 0,
      SourceType: 1,
      DataLen: audio.data.length,
      Data: audio.data.toString('base64'),
      ConvertNumMode: 1,
      HotwordList: 'DeepSeek|11,RAG|9',
    })
    for (const paidKey of ['EmotionRecognition', 'SpeakerDiarization', 'CallbackUrl', 'HotwordId', 'Extra']) {
      expect(create.body[paidKey]).toBeUndefined()
    }
    expect(calls.filter((call) => call.headers['x-tc-action'] === 'CreateRecTask')).toHaveLength(1)
    expect(calls.filter((call) => call.headers['x-tc-action'] === 'DescribeTaskStatus')).toHaveLength(3)
  })

  it('strips timestamp prefixes from Result when ResultDetail is absent', async () => {
    let polled = 0
    const { fetchImpl } = scriptedFetch((action) => {
      if (action === 'CreateRecTask') return { body: { Response: { Data: { TaskId: '7' } } } }
      polled += 1
      return {
        body: {
          Response: {
            RequestId: 'ok',
            Data: {
              Status: 2,
              AudioDuration: 4,
              Result: '[0:0.020,0:2.380] Hello world,\n[0:2.380,0:4.000] second line.\n',
            },
          },
        },
      }
    })
    const clock = fakeClock()
    const result = await transcribeTencent({
      provider: { ...PROVIDER, model: '16k_zh-PY' },
      credential: CRED,
      audio,
      fetchImpl,
      sleepImpl: clock.sleepImpl,
      nowImpl: clock.nowImpl,
    })
    expect(result.text).toBe('Hello world,\nsecond line.')
    expect(polled).toBe(1)
  })

  it('rejects engines outside the free general-engine whitelist without calling the API', async () => {
    let called = false
    const fetchImpl = (async () => {
      called = true
      return jsonResponse({})
    }) as typeof fetch
    await expect(
      transcribeTencent({
        provider: { ...PROVIDER, model: '16k_zh_en_2.0' },
        credential: CRED,
        audio,
        fetchImpl,
      }),
    ).rejects.toMatchObject({ category: 'invalid-request' })
    expect(called).toBe(false)
  })

  it('rejects audio chunks at or above the 5 MB inline upload limit', async () => {
    let called = false
    const fetchImpl = (async () => {
      called = true
      return jsonResponse({})
    }) as typeof fetch
    const big = { data: Buffer.alloc(5 * 1024 * 1024, 1), filename: 'big.mp3' }
    await expect(
      transcribeTencent({ provider: PROVIDER, credential: CRED, audio: big, fetchImpl }),
    ).rejects.toMatchObject({ category: 'invalid-request' })
    expect(called).toBe(false)
  })

  it.each([
    ['AuthFailure.InvalidAuthorization', 'auth-required', false],
    ['FailedOperation.UserNotRegistered', 'provider-unavailable', false],
    ['FailedOperation.UserHasNoFreeAmount', 'provider-unavailable', false],
    ['RequestLimitExceeded', 'rate-limited', true],
    ['InvalidParameterValue', 'invalid-request', false],
  ])('maps Tencent error %s to %s', async (code, category, retryable) => {
    const { fetchImpl } = scriptedFetch((action) => {
      if (action === 'CreateRecTask') {
        return {
          body: {
            Response: {
              RequestId: 'req-error',
              Error: { Code: code, Message: 'mapped test error' },
            },
          },
        }
      }
      throw new Error('should not poll after create failure')
    })
    let thrown: unknown
    try {
      await transcribeTencent({ provider: PROVIDER, credential: CRED, audio, fetchImpl })
    } catch (error) {
      thrown = error
    }
    expect(thrown).toBeInstanceOf(IngestError)
    const err = thrown as IngestError
    expect(err.category).toBe(category)
    expect(err.retryable).toBe(retryable)
    expect(err.technical).toContain('req-error')
    expect(err.technical).not.toContain(CRED.secretKey)
    if (code === 'AuthFailure.InvalidAuthorization') expect(err.nextAction).toBe('settings-transcription')
  })

  it('surfaces a failed task without resubmitting and keeps the TaskId only in technical detail', async () => {
    const { fetchImpl, calls } = scriptedFetch((action) => {
      if (action === 'CreateRecTask') return { body: { Response: { Data: { TaskId: 999 } } } }
      return {
        body: {
          Response: {
            RequestId: 'r-fail',
            Data: { TaskId: 999, Status: 3, StatusStr: 'failed', ErrorMsg: 'engine failed' },
          },
        },
      }
    })
    const clock = fakeClock()
    let thrown: unknown
    try {
      await transcribeTencent({
        provider: PROVIDER,
        credential: CRED,
        audio,
        fetchImpl,
        sleepImpl: clock.sleepImpl,
        nowImpl: clock.nowImpl,
      })
    } catch (error) {
      thrown = error
    }
    expect(thrown).toBeInstanceOf(IngestError)
    const err = thrown as IngestError
    expect(err.category).toBe('provider-unavailable')
    expect(err.retryable).toBe(false)
    expect(err.technical).toContain('999')
    expect(err.technical).not.toContain(CRED.secretKey)
    expect(calls.filter((call) => call.headers['x-tc-action'] === 'CreateRecTask')).toHaveLength(1)
  })

  it('times out waiting for the task with a non-retryable error', async () => {
    const { fetchImpl } = scriptedFetch((action) => {
      if (action === 'CreateRecTask') return { body: { Response: { Data: { TaskId: 5 } } } }
      return { body: { Response: { RequestId: 'r', Data: { TaskId: 5, Status: 1, StatusStr: 'doing' } } } }
    })
    const clock = fakeClock()
    let thrown: unknown
    try {
      await transcribeTencent({
        provider: PROVIDER,
        credential: CRED,
        audio,
        fetchImpl,
        sleepImpl: clock.sleepImpl,
        nowImpl: clock.nowImpl,
        timeoutMs: 5000,
      })
    } catch (error) {
      thrown = error
    }
    expect(thrown).toBeInstanceOf(IngestError)
    expect((thrown as IngestError).category).toBe('provider-unavailable')
    expect((thrown as IngestError).retryable).toBe(false)
    expect(clock.elapsed()).toBeGreaterThanOrEqual(5000)
  })

  it('tolerates transient status query failures using the same TaskId', async () => {
    let statusCalls = 0
    const { fetchImpl, calls } = scriptedFetch((action) => {
      if (action === 'CreateRecTask') return { body: { Response: { Data: { TaskId: 1234 } } } }
      statusCalls += 1
      if (statusCalls === 1) return { status: 502, body: { message: 'bad gateway' } }
      if (statusCalls === 2) return { body: { Response: { RequestId: 'tx', Error: { Code: 'InternalError', Message: 'oops' } } } }
      return { body: { Response: { RequestId: 'ok', Data: { Status: 2, Result: '[0:0.0,0:1.0] done' } } } }
    })
    const clock = fakeClock()
    const result = await transcribeTencent({
      provider: PROVIDER,
      credential: CRED,
      audio,
      fetchImpl,
      sleepImpl: clock.sleepImpl,
      nowImpl: clock.nowImpl,
    })
    expect(result.text).toBe('done')
    expect(calls.filter((call) => call.headers['x-tc-action'] === 'CreateRecTask')).toHaveLength(1)
    expect(calls.filter((call) => call.headers['x-tc-action'] === 'DescribeTaskStatus')).toHaveLength(3)
  })

  it('probes credentials with a read-only action that does not submit audio', async () => {
    const { fetchImpl, calls } = scriptedFetch((action) => {
      expect(action).toBe('GetAsrVocabList')
      return { body: { Response: { RequestId: 'probe', VocabList: [], TotalCount: 0 } } }
    })
    await probeTencentCredential({ credential: CRED, fetchImpl })
    expect(calls).toHaveLength(1)
    expect(calls[0]!.body).toEqual({ Offset: 0, Limit: 1 })
    expect(calls[0]!.headers['x-tc-action']).toBe('GetAsrVocabList')
    expect(calls[0]!.headers['authorization']).not.toContain(CRED.secretKey)
  })
})
