/**
 * Tencent Cloud recording-file speech recognition (ASR) adapter.
 *
 * Uses the general engines only (`16k_zh` / `16k_zh-PY`) because big-model
 * engines are not covered by the monthly free allowance. Audio is uploaded
 * inline as base64 (`SourceType=1`, < 5 MB) and the asynchronous task is polled
 * through `DescribeTaskStatus`. Every secret is passed in by the caller and
 * never appears in errors, logs or technical details.
 */
import { createHash, createHmac } from 'node:crypto'
import {
  TENCENT_TRANSCRIPTION_ENGINES,
  type TranscriptionProviderConfig,
} from '../types.js'
import { IngestError, classifyHttpStatus, safeTechnical, toIngestError } from './errors.js'
import { isAbortLike, withTimeout } from './http.js'

export const TENCENT_ASR_HOST = 'asr.tencentcloudapi.com'
export const TENCENT_ASR_ENDPOINT = `https://${TENCENT_ASR_HOST}`
export const TENCENT_ASR_VERSION = '2019-06-14'
export const TENCENT_ASR_SERVICE = 'asr'
/** Tencent Cloud rejects inline audio (`SourceType=1`) at 5 MB and above. */
export const TENCENT_MAX_AUDIO_BYTES = 5 * 1024 * 1024
export const TENCENT_DEFAULT_POLL_TIMEOUT_MS = 5 * 60 * 1000
const TENCENT_REQUEST_TIMEOUT_MS = 30_000

export interface TencentCredential {
  secretId: string
  secretKey: string
}

/** Parse the JSON credential bundle stored under a provider's credentialRef. */
export function parseTencentCredential(raw: string | undefined): TencentCredential | undefined {
  if (typeof raw !== 'string') return undefined
  const text = raw.trim()
  if (text === '') return undefined
  try {
    const parsed: unknown = JSON.parse(text)
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return undefined
    const record = parsed as Record<string, unknown>
    const secretId = typeof record['secretId'] === 'string' ? record['secretId'].trim() : ''
    const secretKey = typeof record['secretKey'] === 'string' ? record['secretKey'].trim() : ''
    if (secretId === '' || secretKey === '') return undefined
    return { secretId, secretKey }
  } catch {
    return undefined
  }
}

export interface TencentHotword {
  term: string
  weight: number
}

export interface TencentAudioUpload {
  data: Uint8Array | Buffer
  filename: string
  mimeType?: string
}

export interface TencentTranscriptionOptions {
  provider: Pick<TranscriptionProviderConfig, 'id' | 'label' | 'baseUrl' | 'model' | 'timeoutMs'>
  credential: TencentCredential
  audio: TencentAudioUpload
  hotwords?: TencentHotword[]
  signal?: AbortSignal
  timeoutMs?: number
  fetchImpl?: typeof fetch
  sleepImpl?: (ms: number, signal?: AbortSignal) => Promise<void>
  nowImpl?: () => number
}

export interface TencentTranscriptionResult {
  text: string
  providerId: string
  providerLabel: string
  model: string
  audioSeconds?: number
}

export interface TencentRequestOptions {
  credential: TencentCredential
  action: string
  payload: Record<string, unknown>
  endpoint?: string
  signal?: AbortSignal
  timeoutMs?: number
  fetchImpl?: typeof fetch
}

function sha256Hex(input: string | Uint8Array): string {
  return createHash('sha256').update(input).digest('hex')
}

function hmacSha256(key: string | Buffer, input: string): Buffer {
  return createHmac('sha256', key).update(input).digest()
}

/**
 * Build a TC3-HMAC-SHA256 Authorization header (Tencent Cloud API v3).
 * Exported for deterministic unit tests.
 */
export function tc3Authorization(options: {
  secretId: string
  secretKey: string
  host: string
  service?: string
  action: string
  payload: string
  timestamp: number
}): string {
  const service = options.service ?? TENCENT_ASR_SERVICE
  const date = new Date(options.timestamp * 1000).toISOString().slice(0, 10)
  const contentType = 'application/json; charset=utf-8'
  const signedHeaders = 'content-type;host'
  const canonicalHeaders = `content-type:${contentType}\nhost:${options.host}\n`
  const canonicalRequest = [
    'POST',
    '/',
    '',
    canonicalHeaders,
    signedHeaders,
    sha256Hex(options.payload),
  ].join('\n')
  const credentialScope = `${date}/${service}/tc3_request`
  const stringToSign = [
    'TC3-HMAC-SHA256',
    String(options.timestamp),
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n')
  const secretDate = hmacSha256(`TC3${options.secretKey}`, date)
  const secretService = hmacSha256(secretDate, service)
  const secretSigning = hmacSha256(secretService, 'tc3_request')
  const signature = hmacSha256(secretSigning, stringToSign).toString('hex')
  return `TC3-HMAC-SHA256 Credential=${options.secretId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`
}

/** Signed headers for one Tencent Cloud API action. Exported for tests. */
export function tencentSignedHeaders(options: {
  credential: TencentCredential
  action: string
  payload: string
  timestamp: number
  host?: string
}): Record<string, string> {
  const host = options.host ?? TENCENT_ASR_HOST
  const timestamp = String(options.timestamp)
  return {
    'Content-Type': 'application/json; charset=utf-8',
    Host: host,
    'X-TC-Action': options.action,
    'X-TC-Timestamp': timestamp,
    'X-TC-Version': TENCENT_ASR_VERSION,
    Authorization: tc3Authorization({
      secretId: options.credential.secretId,
      secretKey: options.credential.secretKey,
      host,
      service: TENCENT_ASR_SERVICE,
      action: options.action,
      payload: options.payload,
      timestamp: options.timestamp,
    }),
  }
}

const AUTH_CODES = new Set([
  'AuthFailure',
  'AuthFailure.UnauthorizedOperation',
  'AuthFailure.InvalidAuthorization',
  'InvalidAuthorization',
  'UnauthorizedOperation',
])

const QUOTA_CODES = new Set([
  'FailedOperation.UserHasNoFreeAmount',
  'FailedOperation.UserHasNoAmount',
  'FailedOperation.ServiceIsolate',
])

function redactMessage(message: string): string {
  // Avoid embedding raw credential-like values from upstream messages.
  return message.replace(/\s+/g, ' ').trim().slice(0, 300)
}

function tencentApiError(code: string, message: string, requestId?: string): IngestError {
  const label = '腾讯云录音文件识别'
  const technical = `Tencent ASR code=${code}${message ? ` message=${redactMessage(message)}` : ''}${requestId !== undefined ? ` requestId=${requestId}` : ''}`
  if (AUTH_CODES.has(code) || code.startsWith('AuthFailure.') || code.startsWith('UnauthorizedOperation')) {
    return new IngestError(`${label}鉴权失败，请检查腾讯云 SecretId 与 SecretKey。`, {
      category: 'auth-required',
      retryable: false,
      hint: '前往「设置 → 采集与转写」检查腾讯云凭据，并确认该密钥有语音识别权限。',
      nextAction: 'settings-transcription',
      technical,
    })
  }
  if (code === 'FailedOperation.UserNotRegistered') {
    return new IngestError(`${label}尚未开通，请先在腾讯云控制台开通「录音文件识别」服务。`, {
      category: 'provider-unavailable',
      retryable: false,
      hint: '登录腾讯云语音识别控制台开通服务后重试；该服务默认不开启后付费。',
      nextAction: 'settings-transcription',
      technical,
    })
  }
  if (QUOTA_CODES.has(code)) {
    return new IngestError(
      `${label}本月免费额度可能已用完（或账号欠费/服务被隔离）。`,
      {
        category: 'provider-unavailable',
        retryable: false,
        hint: '可在腾讯云控制台查看免费额度用量；保持后付费关闭就不会产生费用。已配置备用转写服务时会自动切换。',
        nextAction: 'settings-transcription',
        technical,
      },
    )
  }
  if (code === 'RequestLimitExceeded' || code.startsWith('RequestLimitExceeded.')) {
    return new IngestError(`${label}请求过于频繁，请稍后重试。`, {
      category: 'rate-limited',
      retryable: true,
      hint: '稍后重试转写。',
      nextAction: 'retry',
      technical,
    })
  }
  if (
    code === 'InvalidParameter' ||
    code === 'InvalidParameterValue' ||
    code === 'MissingParameter' ||
    code.startsWith('InvalidParameterValue.')
  ) {
    return new IngestError(`${label}请求参数有误：${message || code}`, {
      category: 'invalid-request',
      retryable: false,
      hint: '请检查腾讯云转写服务的引擎等配置。',
      nextAction: 'settings-transcription',
      technical,
    })
  }
  if (code === 'FailedOperation.ErrorRecognize' || code === 'FailedOperation.ErrorDownFile') {
    return new IngestError(`${label}未能识别这段音频（${message || code}）。`, {
      category: 'provider-unavailable',
      retryable: true,
      hint: '可重试；若反复失败会尝试备用转写服务。',
      nextAction: 'retry',
      technical,
    })
  }
  return new IngestError(`${label}服务返回错误：${message || code}`, {
    category: 'provider-unavailable',
    retryable: true,
    hint: '请稍后重试；如持续失败请检查腾讯云服务状态。',
    nextAction: 'retry',
    technical,
  })
}

interface TencentEnvelope {
  Response?: Record<string, unknown>
}

/** POST one signed Tencent Cloud API action and return its `Response` object. */
export async function callTencentAction(options: TencentRequestOptions): Promise<Record<string, unknown>> {
  const endpoint = options.endpoint?.trim() || TENCENT_ASR_ENDPOINT
  let url: URL
  try {
    url = new URL(endpoint)
  } catch {
    throw new IngestError('腾讯云录音文件识别的服务地址无效。', {
      category: 'invalid-request',
      retryable: false,
      hint: '前往「设置 → 采集与转写」修正腾讯云转写服务配置。',
      nextAction: 'settings-transcription',
    })
  }
  const timestamp = Math.floor(Date.now() / 1000)
  const payload = JSON.stringify(options.payload)
  const headers = tencentSignedHeaders({
    credential: options.credential,
    action: options.action,
    payload,
    timestamp,
    host: url.host,
  })
  const fetchImpl = options.fetchImpl ?? fetch
  const timeoutMs = options.timeoutMs ?? TENCENT_REQUEST_TIMEOUT_MS
  const signal = withTimeout(options.signal, timeoutMs)
  let response: Response
  try {
    response = await fetchImpl(endpoint, {
      method: 'POST',
      headers,
      body: payload,
      signal,
    })
  } catch (error) {
    if (error instanceof IngestError) throw error
    if (isAbortLike(error)) {
      throw toIngestError(error, {
        category: isAbortLike(error) ? 'network' : 'internal',
        message: '腾讯云录音文件识别请求超时或被取消。',
        retryable: true,
        nextAction: 'retry',
      })
    }
    throw toIngestError(error, {
      category: 'network',
      message: '网络连接失败，暂时无法连接腾讯云录音文件识别。',
      retryable: true,
      nextAction: 'retry',
    })
  }
  if (!response.ok) {
    const classified = classifyHttpStatus(response.status, {
      service: '腾讯云录音文件识别',
      feature: 'transcription',
    })
    throw new IngestError(classified.message, {
      category: classified.category,
      retryable: classified.retryable,
      hint: classified.hint,
      nextAction: classified.nextAction,
      status: response.status,
      technical: `HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''}`,
    })
  }
  let data: unknown
  try {
    data = await response.json()
  } catch (error) {
    throw new IngestError('腾讯云录音文件识别返回的内容无法解析，文字稿尚未生成。', {
      category: 'parse-failed',
      retryable: true,
      hint: '请稍后重试；如果反复出现，请检查腾讯云服务状态。',
      nextAction: 'retry',
      technical: safeTechnical(error),
    })
  }
  const envelope = data !== null && typeof data === 'object' ? (data as TencentEnvelope) : {}
  const body = envelope.Response
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new IngestError('腾讯云录音文件识别返回的结果格式异常。', {
      category: 'parse-failed',
      retryable: true,
      hint: '请稍后重试。',
      nextAction: 'retry',
    })
  }
  const error = body['Error']
  if (error !== null && typeof error === 'object' && !Array.isArray(error)) {
    const record = error as Record<string, unknown>
    const code = typeof record['Code'] === 'string' ? record['Code'] : 'UnknownError'
    const message = typeof record['Message'] === 'string' ? record['Message'] : ''
    const requestId = typeof body['RequestId'] === 'string' ? body['RequestId'] : undefined
    throw tencentApiError(code, message, requestId)
  }
  return body
}

function sleepMs(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve()
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = (): void => {
      clearTimeout(timer)
      resolve()
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

/** Build `HotwordList` (`词|权重,词|权重`) from automatic hotwords, preserving order. */
export function formatTencentHotwordList(hotwords: readonly TencentHotword[] | undefined): string | undefined {
  if (!Array.isArray(hotwords) || hotwords.length === 0) return undefined
  const parts: string[] = []
  const seen = new Set<string>()
  for (const item of hotwords) {
    if (parts.length >= 128) break
    if (item === null || typeof item !== 'object') continue
    const term = typeof item.term === 'string' ? item.term.trim() : ''
    if (term.length < 2 || term.length > 30) continue
    if (/[|,\r\n]/.test(term)) continue
    if (/^\d+$/.test(term)) continue
    const han = (term.match(/\p{Script=Han}/gu) ?? []).length
    if (han > 10) continue
    const weight = Math.max(1, Math.min(11, Math.round(Number.isFinite(item.weight) ? item.weight : 5)))
    const key = term.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    parts.push(`${term}|${weight}`)
  }
  return parts.length > 0 ? parts.join(',') : undefined
}

function extractTencentText(data: Record<string, unknown>): string {
  const details = data['ResultDetail']
  if (Array.isArray(details)) {
    const sentences = details
      .map((item) => {
        if (item === null || typeof item !== 'object') return ''
        const record = item as Record<string, unknown>
        const sentence = record['FinalSentence'] ?? record['SliceSentence']
        return typeof sentence === 'string' ? sentence.trim() : ''
      })
      .filter((sentence) => sentence !== '')
    if (sentences.length > 0) return sentences.join('\n')
  }
  const result = data['Result']
  if (typeof result !== 'string') return ''
  return result
    .split(/\r?\n/)
    .map((line) => line.replace(/^\[\d+:\d+(?:\.\d+)?,\d+:\d+(?:\.\d+)?\]\s*/, '').trim())
    .filter((line) => line !== '')
    .join('\n')
}

/**
 * Transcribe one audio chunk with Tencent Cloud recording-file recognition.
 * The caller splits audio into < 5 MB chunks first.
 */
export async function transcribeTencent(options: TencentTranscriptionOptions): Promise<TencentTranscriptionResult> {
  const { provider, credential, audio } = options
  const label = provider.label?.trim() || '腾讯云录音文件识别'
  const engine = provider.model?.trim() ?? ''
  if (!(TENCENT_TRANSCRIPTION_ENGINES as readonly string[]).includes(engine)) {
    throw new IngestError(`${label}的引擎「${engine || '未填写'}」不在免费通用引擎范围内。`, {
      category: 'invalid-request',
      retryable: false,
      hint: '请选择 16k_zh 或 16k_zh-PY（通用引擎，有每月免费额度）。',
      nextAction: 'settings-transcription',
    })
  }
  const raw = Buffer.from(audio.data)
  if (raw.length === 0) {
    throw new IngestError('没有可提交给腾讯云转写的音频数据。', {
      category: 'invalid-request',
      retryable: false,
      hint: '请稍后重试；若反复出现请重新导入视频。',
      nextAction: 'retry',
    })
  }
  if (raw.length >= TENCENT_MAX_AUDIO_BYTES) {
    throw new IngestError('音频分段超过腾讯云 5MB 的提交上限，文字稿尚未生成。', {
      category: 'invalid-request',
      retryable: false,
      hint: '请稍后重试；若反复出现请反馈问题。',
      nextAction: 'retry',
    })
  }
  const fetchImpl = options.fetchImpl ?? fetch
  const sleepImpl = options.sleepImpl ?? sleepMs
  const nowImpl = options.nowImpl ?? (() => Date.now())
  const endpoint = provider.baseUrl?.trim() || TENCENT_ASR_ENDPOINT
  const hotwordList = formatTencentHotwordList(options.hotwords)
  const payload: Record<string, unknown> = {
    EngineModelType: engine,
    ChannelNum: 1,
    ResTextFormat: 0,
    SourceType: 1,
    DataLen: raw.length,
    Data: raw.toString('base64'),
    ConvertNumMode: 1,
  }
  if (hotwordList !== undefined) payload['HotwordList'] = hotwordList

  const created = await callTencentAction({
    credential,
    action: 'CreateRecTask',
    payload,
    endpoint,
    signal: options.signal,
    fetchImpl,
    timeoutMs: TENCENT_REQUEST_TIMEOUT_MS,
  })
  const taskData = created['Data']
  const taskId =
    taskData !== null && typeof taskData === 'object' && !Array.isArray(taskData)
      ? (taskData as Record<string, unknown>)['TaskId']
      : undefined
  if (typeof taskId !== 'number' && typeof taskId !== 'string') {
    throw new IngestError('腾讯云没有返回识别任务编号，文字稿尚未生成。', {
      category: 'parse-failed',
      retryable: true,
      hint: '请稍后重试。',
      nextAction: 'retry',
    })
  }

  const budgetMs =
    typeof options.timeoutMs === 'number' && Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
      ? options.timeoutMs
      : typeof provider.timeoutMs === 'number' && Number.isFinite(provider.timeoutMs) && provider.timeoutMs > 0
        ? provider.timeoutMs
        : TENCENT_DEFAULT_POLL_TIMEOUT_MS
  const deadline = nowImpl() + budgetMs
  let delay = 1000
  let consecutiveQueryFailures = 0
  let lastTransient: IngestError | undefined

  while (true) {
    if (options.signal?.aborted) {
      throw new IngestError('语音转写已取消。', {
        category: 'internal',
        retryable: false,
        nextAction: 'retry',
      })
    }
    if (nowImpl() >= deadline) break
    await sleepImpl(delay, options.signal)
    if (options.signal?.aborted) {
      throw new IngestError('语音转写已取消。', {
        category: 'internal',
        retryable: false,
        nextAction: 'retry',
      })
    }
    let statusResponse: Record<string, unknown>
    try {
      statusResponse = await callTencentAction({
        credential,
        action: 'DescribeTaskStatus',
        payload: { TaskId: taskId },
        endpoint,
        signal: options.signal,
        fetchImpl,
        timeoutMs: TENCENT_REQUEST_TIMEOUT_MS,
      })
    } catch (error) {
      if (options.signal?.aborted) throw error
      if (error instanceof IngestError && error.retryable) {
        consecutiveQueryFailures += 1
        lastTransient = error
        if (consecutiveQueryFailures >= 3) throw error
        delay = Math.min(5000, Math.max(1000, Math.round(delay * 1.5)))
        continue
      }
      throw error
    }
    consecutiveQueryFailures = 0
    const statusData = statusResponse['Data']
    const record =
      statusData !== null && typeof statusData === 'object' && !Array.isArray(statusData)
        ? (statusData as Record<string, unknown>)
        : {}
    const status = typeof record['Status'] === 'number' ? record['Status'] : Number(record['Status'])
    if (status === 2) {
      const text = extractTencentText(record)
      if (text === '') {
        throw new IngestError('腾讯云返回了空识别结果，文字稿尚未生成。', {
          category: 'provider-unavailable',
          retryable: false,
          hint: '该段音频可能没有人声或识别失败；可重试或改用备用转写服务。',
          nextAction: 'retry',
          technical: typeof statusResponse['RequestId'] === 'string' ? `RequestId: ${statusResponse['RequestId']}` : undefined,
        })
      }
      const audioDuration = record['AudioDuration']
      return {
        text,
        providerId: provider.id,
        providerLabel: label,
        model: engine,
        ...(typeof audioDuration === 'number' && Number.isFinite(audioDuration) && audioDuration >= 0
          ? { audioSeconds: audioDuration }
          : {}),
      }
    }
    if (status === 3) {
      const errorMsg = typeof record['ErrorMsg'] === 'string' ? record['ErrorMsg'] : ''
      const requestId = typeof statusResponse['RequestId'] === 'string' ? statusResponse['RequestId'] : undefined
      throw new IngestError(`腾讯云未能识别这段音频${errorMsg ? `：${errorMsg}` : '。'}`, {
        category: 'provider-unavailable',
        retryable: false,
        hint: '可重试或改用备用转写服务。',
        nextAction: 'retry',
        technical: `TaskId ${String(taskId)}${requestId ? `; RequestId: ${requestId}` : ''}`,
      })
    }
    // Status 0 (waiting) / 1 (doing): keep polling with a mild backoff.
    delay = Math.min(5000, Math.round(delay * 1.5))
  }
  throw (
    lastTransient ??
    new IngestError('腾讯云录音文件识别超时，文字稿尚未生成。', {
      category: 'provider-unavailable',
      retryable: false,
      hint: '已停止等待该任务；可重试或改用备用转写服务。',
      nextAction: 'retry',
      technical: `TaskId ${String(taskId)} poll timeout`,
    })
  )
}

/** Lightweight signed read-only check used by the provider test button. */
export async function probeTencentCredential(options: {
  credential: TencentCredential
  endpoint?: string
  signal?: AbortSignal
  timeoutMs?: number
  fetchImpl?: typeof fetch
}): Promise<void> {
  await callTencentAction({
    credential: options.credential,
    action: 'GetAsrVocabList',
    payload: { Offset: 0, Limit: 1 },
    endpoint: options.endpoint,
    signal: options.signal,
    timeoutMs: options.timeoutMs ?? 15_000,
    fetchImpl: options.fetchImpl,
  })
}
