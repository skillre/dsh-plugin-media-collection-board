/**
 * Speech-to-text provider calls (SiliconFlow / OpenAI-compatible endpoints).
 *
 * Built on Node's global FormData/Blob/fetch; no undici import. The API key
 * is passed in by the caller (resolved through DSH credentials) and is never
 * included in returned results, error messages or technical details.
 */
import type { TranscriptionProviderConfig } from '../types.js'
import { IngestError, classifyHttpStatus, toIngestError } from './errors.js'
import { isAbortLike, withTimeout } from './http.js'
import { parseTencentCredential, transcribeTencent, type TencentHotword } from './tencent.js'

export const DEFAULT_TRANSCRIPTION_TIMEOUT_MS = 120_000

export interface TranscriptionAudio {
  data: Uint8Array | Buffer
  filename: string
  mimeType?: string
}

export interface TranscriptionRequest {
  provider: TranscriptionProviderConfig
  /**
   * Provider secret value: an API key for OpenAI-compatible providers, or the
   * JSON `{secretId,secretKey}` bundle for Tencent Cloud.
   */
  apiKey: string
  audio: TranscriptionAudio
  signal?: AbortSignal
  timeoutMs?: number
  fetchImpl?: typeof fetch
  /** Automatic hotwords (currently used by the Tencent Cloud adapter). */
  hotwords?: TencentHotword[]
  sleepImpl?: (ms: number, signal?: AbortSignal) => Promise<void>
  nowImpl?: () => number
}

export interface TranscriptionResult {
  text: string
  providerId: string
  providerLabel: string
  model: string
  /** Provider-reported audio duration in seconds, when available. */
  audioSeconds?: number
}

/** Build the multipart body shared by the supported provider kinds. */
export function transcriptionForm(
  provider: TranscriptionProviderConfig,
  audio: TranscriptionAudio,
): FormData {
  const form = new FormData()
  const mimeType = audio.mimeType?.trim() || 'audio/mpeg'
  const filename = audio.filename?.trim() || 'audio.mp3'
  // Copy into an ArrayBuffer-backed view so the bytes are always a valid BlobPart.
  const bytes = new Uint8Array(audio.data)
  const blob = new Blob([bytes], { type: mimeType })
  form.append('file', blob, filename)
  form.append('model', provider.model.trim())
  const language = provider.language?.trim()
  if (language !== undefined && language.length > 0) form.append('language', language)
  return form
}

function safeLabel(provider: TranscriptionProviderConfig): string {
  return provider.label?.trim() || '语音转写服务'
}

function authMissingError(label: string): IngestError {
  return new IngestError('语音转写还没有配置好密钥。', {
    category: 'auth-required',
    retryable: false,
    hint: `前往「设置 → 采集与转写」为${label}填写密钥后重试。`,
    nextAction: 'settings-transcription',
  })
}

function missingConfigError(label: string, what: '服务地址' | '模型'): IngestError {
  return new IngestError(`${label}缺少${what}配置。`, {
    category: 'invalid-request',
    retryable: false,
    hint: `前往「设置 → 采集与转写」补全${label}的配置后重试。`,
    nextAction: 'settings-transcription',
  })
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * POST one audio chunk to the provider's transcriptions endpoint and return
 * the trimmed text. Empty/absent text is never treated as success.
 */
export async function transcribeAudio(req: TranscriptionRequest): Promise<TranscriptionResult> {
  const { provider, audio } = req
  const label = safeLabel(provider)
  const apiKey = typeof req.apiKey === 'string' ? req.apiKey.trim() : ''
  if (provider.kind === 'tencent-asr') {
    const credential = parseTencentCredential(apiKey)
    if (credential === undefined) {
      throw new IngestError('腾讯云录音文件识别还没有配置好密钥。', {
        category: 'auth-required',
        retryable: false,
        hint: '前往「设置 → 采集与转写」填写腾讯云 SecretId 与 SecretKey 后重试。',
        nextAction: 'settings-transcription',
      })
    }
    return await transcribeTencent({
      provider,
      credential,
      audio,
      ...(req.hotwords !== undefined ? { hotwords: req.hotwords } : {}),
      ...(req.signal !== undefined ? { signal: req.signal } : {}),
      ...(req.timeoutMs !== undefined ? { timeoutMs: req.timeoutMs } : {}),
      ...(req.fetchImpl !== undefined ? { fetchImpl: req.fetchImpl } : {}),
      ...(req.sleepImpl !== undefined ? { sleepImpl: req.sleepImpl } : {}),
      ...(req.nowImpl !== undefined ? { nowImpl: req.nowImpl } : {}),
    })
  }
  if (apiKey.length === 0) throw authMissingError(label)

  const endpoint = provider.baseUrl?.trim() ?? ''
  if (endpoint.length === 0) throw missingConfigError(label, '服务地址')
  const model = provider.model?.trim() ?? ''
  if (model.length === 0) throw missingConfigError(label, '模型')

  const fetchImpl = req.fetchImpl ?? fetch
  const timeoutMs = req.timeoutMs ?? provider.timeoutMs ?? DEFAULT_TRANSCRIPTION_TIMEOUT_MS
  const signal = withTimeout(req.signal, timeoutMs)
  const form = transcriptionForm(provider, audio)

  let response: Response
  try {
    response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
      signal,
    })
  } catch (error) {
    if (error instanceof IngestError) throw error
    throw toIngestError(error, {
      category: 'network',
      message: `网络连接失败，暂时无法连接${label}。`,
      retryable: true,
      nextAction: 'retry',
    })
  }

  if (!response.ok) {
    const status = response.status
    const classified = classifyHttpStatus(status, { service: label, feature: 'transcription' })
    throw new IngestError(classified.message, {
      category: classified.category,
      retryable: classified.retryable,
      hint: classified.hint,
      nextAction: classified.nextAction,
      status,
      technical: `HTTP ${status}${response.statusText ? ` ${response.statusText}` : ''}`,
    })
  }

  let data: unknown
  try {
    data = await response.json()
  } catch (error) {
    if (isAbortLike(error)) {
      throw toIngestError(error, {
        category: 'network',
        message: '请求超时或被取消',
        retryable: true,
        nextAction: 'retry',
      })
    }
    throw new IngestError('语音转写服务返回的内容无法解析，文字稿尚未生成。', {
      category: 'parse-failed',
      retryable: true,
      hint: '请稍后重试；如果反复出现，请检查转写服务地址与模型配置。',
      nextAction: 'retry',
      technical: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
    })
  }

  if (!isRecord(data) || typeof data['text'] !== 'string') {
    throw new IngestError('语音转写服务返回的结果中没有文字稿，文字稿尚未生成。', {
      category: 'parse-failed',
      retryable: true,
      hint: '请稍后重试；如果反复出现，请检查该模型是否支持语音转写。',
      nextAction: 'retry',
    })
  }

  const text = data['text'].trim()
  if (text.length === 0) {
    throw new IngestError('语音转写服务返回了空结果，文字稿尚未生成。', {
      category: 'provider-unavailable',
      retryable: true,
      hint: '请稍后重试；如果音频中没有可识别的人声，文字稿可能为空。',
      nextAction: 'retry',
    })
  }

  return {
    text,
    providerId: provider.id,
    providerLabel: provider.label,
    model: provider.model,
  }
}

export interface TranscriptionProviderStatusView {
  configured: boolean
  status: 'ready' | 'unconfigured' | 'unchecked'
  message?: string
}

/**
 * Configuration-only status. Network health (鉴权失败/不可达) is set by the
 * Host's explicit provider test action, not by this helper.
 */
export function transcriptionProviderStatus(
  provider: TranscriptionProviderConfig,
  credentialResolvable: boolean,
): TranscriptionProviderStatusView {
  if (!provider.enabled) {
    return { configured: false, status: 'unconfigured', message: '未启用' }
  }
  if ((provider.baseUrl ?? '').trim().length === 0) {
    return { configured: false, status: 'unconfigured', message: '缺少服务地址' }
  }
  if ((provider.model ?? '').trim().length === 0) {
    return { configured: false, status: 'unconfigured', message: '缺少模型' }
  }
  if (!credentialResolvable) {
    return { configured: false, status: 'unconfigured', message: '未配置密钥' }
  }
  return { configured: true, status: 'ready' }
}
