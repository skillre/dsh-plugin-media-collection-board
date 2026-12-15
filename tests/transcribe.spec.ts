import { describe, expect, it, vi } from 'vitest'
import type { TranscriptionProviderConfig } from '../src/types.js'
import { IngestError } from '../src/ingest/errors.js'
import {
  transcribeAudio,
  transcriptionForm,
  transcriptionProviderStatus,
} from '../src/ingest/transcribe.js'

const API_KEY = 'sk-unit-test-secret-1234567890'

const siliconflow: TranscriptionProviderConfig = {
  id: 'siliconflow',
  kind: 'siliconflow',
  label: '硅基流动 SenseVoice',
  enabled: true,
  baseUrl: 'https://api.siliconflow.cn/v1/audio/transcriptions',
  model: 'FunAudioLLM/SenseVoiceSmall',
  credentialRef: 'MEDIA_COLLECTION_BOARD_SILICONFLOW',
}

function customProvider(overrides: Partial<TranscriptionProviderConfig> = {}): TranscriptionProviderConfig {
  return {
    id: 'custom',
    kind: 'openai-compatible',
    label: '自定义转写',
    enabled: true,
    baseUrl: 'https://transcribe.test/v1/audio/transcriptions',
    model: 'whisper-1',
    credentialRef: 'MEDIA_COLLECTION_BOARD_CUSTOM',
    ...overrides,
  }
}

const audio = {
  data: new Uint8Array([1, 2, 3]),
  filename: 'chunk-001.mp3',
}

interface FakeJsonResponseInit {
  status?: number
  statusText?: string
  jsonError?: unknown
}

function jsonResponse(data: unknown, init: FakeJsonResponseInit = {}): Response {
  const status = init.status ?? 200
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: init.statusText ?? '',
    headers: new Headers({ 'content-type': 'application/json' }),
    body: null,
    json: async () => {
      if (init.jsonError !== undefined) throw init.jsonError
      return data
    },
    text: async () => JSON.stringify(data),
  } as unknown as Response
}

async function catchAsync(promise: Promise<unknown>): Promise<IngestError> {
  try {
    await promise
  } catch (error) {
    expect(error).toBeInstanceOf(IngestError)
    return error as IngestError
  }
  throw new Error('expected promise to reject')
}

describe('transcriptionForm', () => {
  it('sends file, filename, mime type and model, with no language unless configured', async () => {
    const form = transcriptionForm(siliconflow, audio)
    const file = form.get('file')
    expect(file).toBeInstanceOf(Blob)
    expect((file as File).name).toBe('chunk-001.mp3')
    expect((file as Blob).type).toBe('audio/mpeg')
    expect((file as Blob).size).toBe(3)
    expect(new Uint8Array(await (file as Blob).arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]))
    expect(form.get('model')).toBe('FunAudioLLM/SenseVoiceSmall')
    expect(form.has('language')).toBe(false)
    expect([...form.keys()].sort()).toEqual(['file', 'model'])
  })

  it('accepts Buffer data and an explicit mime type and filename', async () => {
    const form = transcriptionForm(siliconflow, {
      data: Buffer.from([4, 5, 6, 7]),
      filename: 'cue.wav',
      mimeType: 'audio/wav',
    })
    const file = form.get('file') as File
    expect(file.name).toBe('cue.wav')
    expect(file.type).toBe('audio/wav')
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(new Uint8Array([4, 5, 6, 7]))
  })

  it('includes language when explicitly set, for both provider kinds', () => {
    const custom = transcriptionForm(customProvider({ language: 'zh' }), audio)
    expect(custom.get('language')).toBe('zh')
    expect(custom.get('model')).toBe('whisper-1')
    expect(custom.has('file')).toBe(true)

    const sf = transcriptionForm({ ...siliconflow, language: ' en ' }, audio)
    expect(sf.get('language')).toBe('en')
  })

  it('falls back to audio.mp3 and audio/mpeg when filename/mime are blank', () => {
    const form = transcriptionForm(siliconflow, { data: new Uint8Array([1]), filename: '  ' })
    const file = form.get('file') as File
    expect(file.name).toBe('audio.mp3')
    expect(file.type).toBe('audio/mpeg')
  })
})

describe('transcribeAudio', () => {
  it('POSTs multipart audio with Bearer auth and returns the trimmed transcript', async () => {
    const calls: { url: string; init?: RequestInit }[] = []
    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(input), init })
      return jsonResponse({ text: '  你好，世界。  ' })
    }) as unknown as typeof fetch

    const result = await transcribeAudio({
      provider: siliconflow,
      apiKey: `  ${API_KEY}  `,
      audio,
      fetchImpl,
    })
    expect(result).toEqual({
      text: '你好，世界。',
      providerId: 'siliconflow',
      providerLabel: '硅基流动 SenseVoice',
      model: 'FunAudioLLM/SenseVoiceSmall',
    })
    expect(JSON.stringify(result)).not.toContain(API_KEY)

    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe(siliconflow.baseUrl)
    expect(calls[0].init?.method).toBe('POST')
    expect(calls[0].init?.headers).toEqual({ Authorization: `Bearer ${API_KEY}` })
    expect(calls[0].init?.body).toBeInstanceOf(FormData)
    const body = calls[0].init?.body as FormData
    expect(body.get('model')).toBe(siliconflow.model)
    expect((body.get('file') as File).name).toBe('chunk-001.mp3')
    expect(calls[0].init?.signal).toBeInstanceOf(AbortSignal)
  })

  it('supports a custom OpenAI-compatible provider with language and records actual provider identity', async () => {
    const provider = customProvider({ language: 'zh', model: 'gpt-4o-mini-transcribe' })
    let captured: RequestInit | undefined
    let capturedUrl = ''
    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      capturedUrl = String(input)
      captured = init
      return jsonResponse({ text: '自定义服务的结果' })
    }) as unknown as typeof fetch

    const result = await transcribeAudio({ provider, apiKey: API_KEY, audio, fetchImpl })
    expect(result).toEqual({
      text: '自定义服务的结果',
      providerId: 'custom',
      providerLabel: '自定义转写',
      model: 'gpt-4o-mini-transcribe',
    })
    expect(capturedUrl).toBe(provider.baseUrl)
    const form = captured?.body as FormData
    expect(form.get('language')).toBe('zh')
    expect(form.get('model')).toBe('gpt-4o-mini-transcribe')
    expect(form.get('file')).toBeInstanceOf(Blob)
  })

  it('maps 401/403/402/429/5xx via classifyHttpStatus with the provider label', async () => {
    const cases: {
      status: number
      category: string
      retryable: boolean
      nextAction: string
    }[] = [
      { status: 401, category: 'auth-required', retryable: false, nextAction: 'settings-transcription' },
      { status: 403, category: 'auth-required', retryable: false, nextAction: 'settings-transcription' },
      { status: 402, category: 'quota-exceeded', retryable: false, nextAction: 'settings-transcription' },
      { status: 429, category: 'rate-limited', retryable: true, nextAction: 'retry' },
      { status: 500, category: 'provider-unavailable', retryable: true, nextAction: 'retry' },
      { status: 503, category: 'provider-unavailable', retryable: true, nextAction: 'retry' },
      { status: 400, category: 'invalid-request', retryable: false, nextAction: 'settings-transcription' },
    ]
    for (const item of cases) {
      const fetchImpl = vi.fn(async () =>
        jsonResponse({ error: 'nope' }, { status: item.status, statusText: 'Fail' }),
      ) as unknown as typeof fetch
      const error = await catchAsync(
        transcribeAudio({ provider: siliconflow, apiKey: API_KEY, audio, fetchImpl }),
      )
      expect(error.category).toBe(item.category)
      expect(error.retryable).toBe(item.retryable)
      expect(error.nextAction).toBe(item.nextAction)
      expect(error.status).toBe(item.status)
      expect(error.message).toContain('硅基流动 SenseVoice')
      expect(error.message).not.toContain(API_KEY)
      expect(error.technical ?? '').not.toContain(API_KEY)
      expect(error.hint).toBeTruthy()
    }
  })

  it('treats an empty or whitespace-only transcription as failure, never success', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ text: '   \n\t ' })) as unknown as typeof fetch
    const error = await catchAsync(
      transcribeAudio({ provider: siliconflow, apiKey: API_KEY, audio, fetchImpl }),
    )
    expect(error.category).toBe('provider-unavailable')
    expect(error.retryable).toBe(true)
    expect(error.message).toContain('空结果')
    expect(error.message).toContain('文字稿尚未生成')
    expect(error.nextAction).toBe('retry')
  })

  it('fails with parse-failed when the response has no text field', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ result: 'unexpected shape' })) as unknown as typeof fetch
    const error = await catchAsync(
      transcribeAudio({ provider: siliconflow, apiKey: API_KEY, audio, fetchImpl }),
    )
    expect(error.category).toBe('parse-failed')
    expect(error.retryable).toBe(true)
    expect(error.nextAction).toBe('retry')
    expect(error.message).toContain('文字稿尚未生成')
  })

  it('fails with parse-failed when the response JSON is invalid', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(undefined, { jsonError: new SyntaxError('Unexpected token < in JSON') }),
    ) as unknown as typeof fetch
    const error = await catchAsync(
      transcribeAudio({ provider: siliconflow, apiKey: API_KEY, audio, fetchImpl }),
    )
    expect(error.category).toBe('parse-failed')
    expect(error.retryable).toBe(true)
    expect(error.technical).toContain('SyntaxError')
    expect(error.technical ?? '').not.toContain(API_KEY)
  })

  it('maps network throws to retryable network errors without leaking the key', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError(`fetch failed for Authorization: Bearer ${API_KEY}`)
    }) as unknown as typeof fetch
    const error = await catchAsync(
      transcribeAudio({ provider: siliconflow, apiKey: API_KEY, audio, fetchImpl }),
    )
    expect(error.category).toBe('network')
    expect(error.retryable).toBe(true)
    expect(error.message).toContain('硅基流动 SenseVoice')
    expect(error.message).not.toContain(API_KEY)
    expect(error.technical ?? '').not.toContain(API_KEY)
    expect(error.nextAction).toBe('retry')
  })

  it('maps timeouts to network "请求超时或被取消"', async () => {
    const fetchImpl = vi.fn(
      (_input: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(init.signal?.reason ?? new DOMException('aborted', 'AbortError'))
          })
        }),
    ) as unknown as typeof fetch
    const error = await catchAsync(
      transcribeAudio({
        provider: siliconflow,
        apiKey: API_KEY,
        audio,
        fetchImpl,
        timeoutMs: 15,
      }),
    )
    expect(error.category).toBe('network')
    expect(error.retryable).toBe(true)
    expect(error.message).toBe('请求超时或被取消')
    expect(error.nextAction).toBe('retry')
  })

  it('honours the provider timeoutMs default and caller AbortSignal', async () => {
    const controller = new AbortController()
    controller.abort()
    const fetchImpl = vi.fn(
      (_input: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          if (init?.signal?.aborted) {
            reject(init.signal.reason ?? new DOMException('aborted', 'AbortError'))
          }
        }),
    ) as unknown as typeof fetch
    const error = await catchAsync(
      transcribeAudio({
        provider: customProvider({ timeoutMs: 5000 }),
        apiKey: API_KEY,
        audio,
        fetchImpl,
        signal: controller.signal,
      }),
    )
    expect(error.category).toBe('network')
    expect(error.retryable).toBe(true)
    expect(error.message).toBe('请求超时或被取消')
  })

  it('maps an abort while reading the JSON body to a network error', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(undefined, {
        jsonError: new DOMException('The operation was aborted', 'AbortError'),
      }),
    ) as unknown as typeof fetch
    const error = await catchAsync(
      transcribeAudio({ provider: siliconflow, apiKey: API_KEY, audio, fetchImpl }),
    )
    expect(error.category).toBe('network')
    expect(error.retryable).toBe(true)
    expect(error.message).toBe('请求超时或被取消')
  })

  it('refuses to call the service without an API key or required config', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ text: 'never' })) as unknown as typeof fetch
    const missingKey = await catchAsync(
      transcribeAudio({ provider: siliconflow, apiKey: '   ', audio, fetchImpl }),
    )
    expect(missingKey.category).toBe('auth-required')
    expect(missingKey.retryable).toBe(false)
    expect(missingKey.nextAction).toBe('settings-transcription')
    expect(missingKey.message).toContain('密钥')

    const missingUrl = await catchAsync(
      transcribeAudio({
        provider: customProvider({ baseUrl: '  ' }),
        apiKey: API_KEY,
        audio,
        fetchImpl,
      }),
    )
    expect(missingUrl.category).toBe('invalid-request')
    expect(missingUrl.nextAction).toBe('settings-transcription')
    expect(missingUrl.message).toContain('服务地址')

    const missingModel = await catchAsync(
      transcribeAudio({
        provider: customProvider({ model: '' }),
        apiKey: API_KEY,
        audio,
        fetchImpl,
      }),
    )
    expect(missingModel.category).toBe('invalid-request')
    expect(missingModel.message).toContain('模型')
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})

describe('transcriptionProviderStatus', () => {
  it('is ready only when enabled, configured and the credential resolves', () => {
    expect(transcriptionProviderStatus(siliconflow, true)).toEqual({
      configured: true,
      status: 'ready',
    })
    expect(transcriptionProviderStatus(siliconflow, false)).toEqual({
      configured: false,
      status: 'unconfigured',
      message: '未配置密钥',
    })
  })

  it('explains the first missing configuration item', () => {
    expect(transcriptionProviderStatus({ ...siliconflow, enabled: false }, false)).toEqual({
      configured: false,
      status: 'unconfigured',
      message: '未启用',
    })
    expect(transcriptionProviderStatus({ ...siliconflow, baseUrl: '  ' }, true).message).toBe(
      '缺少服务地址',
    )
    expect(transcriptionProviderStatus({ ...siliconflow, model: '' }, true).message).toBe(
      '缺少模型',
    )
    const incomplete = { ...siliconflow, model: '', baseUrl: '' }
    expect(transcriptionProviderStatus(incomplete, true).configured).toBe(false)
    expect(transcriptionProviderStatus(incomplete, true).message).toBe('缺少服务地址')
  })
})
