/**
 * Unified ingest errors.
 *
 * Every failure that can surface in the UI is an `IngestError` carrying a
 * design-system ErrorCategory, a retryable flag and an actionable Chinese
 * message. `technical` is for troubleshooting only and is always scrubbed of
 * common credential shapes before it is stored.
 */
import type { ErrorCategory, Failure, NextAction } from '../types.js'
import { isAbortLike } from './http.js'

const MAX_TECHNICAL_LENGTH = 800

export interface IngestErrorOptions {
  category?: ErrorCategory
  retryable?: boolean
  hint?: string
  nextAction?: NextAction
  technical?: string
  status?: number
  cause?: unknown
}

/** Remove common credential shapes from free-form technical text. */
export function redactSecrets(input: string): string {
  if (!input) return input
  let text = input
  // Authorization headers / Bearer tokens.
  text = text.replace(/(authorization\s*[:=]\s*)[^\r\n,;]+/gi, '$1[redacted]')
  text = text.replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]')
  // Cookie headers.
  text = text.replace(/((?:set-)?cookie\s*[:=]\s*)[^\r\n]+/gi, '$1[redacted]')
  // OpenAI-style and similar opaque keys.
  text = text.replace(/\bsk-[A-Za-z0-9_-]{4,}/g, '[redacted]')
  // Credential-looking query parameters / cookie pairs.
  text = text.replace(
    /([?&;,\s](?:api[_-]?key|apikey|access[_-]?token|refresh[_-]?token|token|key|sign|signature|ttwid|x-ttwid)=)[^&#;\s,]+/gi,
    '$1[redacted]',
  )
  return text
}

/** Scrub, trim and bound a technical detail string; returns undefined when empty. */
export function safeTechnical(value: unknown, maxLength: number = MAX_TECHNICAL_LENGTH): string | undefined {
  if (value === undefined || value === null) return undefined
  let text: string
  if (typeof value === 'string') text = value
  else if (value instanceof Error) text = value.message
  else {
    try {
      text = String(value)
    } catch {
      text = ''
    }
  }
  text = redactSecrets(text).trim()
  if (!text) return undefined
  if (text.length > maxLength) text = `${text.slice(0, maxLength)}…`
  return text
}

export class IngestError extends Error {
  readonly category: ErrorCategory
  readonly retryable: boolean
  readonly hint?: string
  readonly nextAction?: NextAction
  readonly technical?: string
  readonly status?: number

  constructor(message: string, options: IngestErrorOptions = {}) {
    if (options.cause === undefined) super(message)
    else super(message, { cause: options.cause })
    this.name = 'IngestError'
    this.category = options.category ?? 'internal'
    this.retryable = options.retryable ?? false
    this.hint = options.hint
    this.nextAction = options.nextAction
    this.technical = safeTechnical(options.technical)
    this.status = options.status
  }
}

export interface HttpStatusContext {
  /** Human label of the upstream service (provider label, "抖音" etc.). */
  service?: string
  /** Which settings page should be offered for auth/quota/config problems. */
  feature?: 'collection' | 'transcription'
}

export interface HttpStatusClassification {
  category: ErrorCategory
  retryable: boolean
  message: string
  hint?: string
  nextAction?: NextAction
}

function settingsAction(context: HttpStatusContext | undefined): NextAction | undefined {
  if (context?.feature === 'transcription') return 'settings-transcription'
  if (context?.feature === 'collection') return 'settings-collection'
  return undefined
}

/**
 * Map an HTTP status to a user-facing error classification.
 * 429 and 5xx are the only retryable HTTP classes here.
 */
export function classifyHttpStatus(status: number, context?: HttpStatusContext): HttpStatusClassification {
  const service = context?.service?.trim() || '服务'
  const settings = settingsAction(context)

  if (status === 401 || status === 403) {
    return {
      category: 'auth-required',
      retryable: false,
      message: `${service}鉴权失败，请检查密钥或授权是否有效。`,
      hint: '前往「设置 → 采集与转写」检查凭据后重试。',
      ...(settings === undefined ? {} : { nextAction: settings }),
    }
  }

  if (status === 404 || status === 410) {
    return {
      category: 'content-unavailable',
      retryable: false,
      message: `${service}返回的内容不存在或已不可访问。`,
      hint: '原内容可能已删除或设为私密；已保存的收藏、笔记不受影响。',
    }
  }

  if (status === 429) {
    return {
      category: 'rate-limited',
      retryable: true,
      message: `${service}请求过于频繁，已被限流。`,
      hint: '请稍候片刻再重试。',
      nextAction: 'retry',
    }
  }

  if (status === 402) {
    return {
      category: 'quota-exceeded',
      retryable: false,
      message: `${service}的配额已用尽或账户余额不足。`,
      hint: '请前往服务商检查额度或充值后重试。',
      ...(settings === undefined ? {} : { nextAction: settings }),
    }
  }

  if (status >= 500 && status <= 599) {
    return {
      category: 'provider-unavailable',
      retryable: true,
      message: `${service}暂时不可用，请稍后重试。`,
      hint: '服务端可能临时异常，请稍等片刻再试。',
      nextAction: 'retry',
    }
  }

  if (status >= 400 && status <= 499) {
    const invalid = status === 400 || status === 413 || status === 415 || status === 422
    if (invalid) {
      return {
        category: 'invalid-request',
        retryable: false,
        message: `${service}无法处理这次请求（HTTP ${status}）。`,
        hint: '请检查服务地址、模型名或请求内容后重试。',
        ...(settings === undefined ? {} : { nextAction: settings }),
      }
    }
    return {
      category: 'provider-unavailable',
      retryable: false,
      message: `${service}暂时无法完成请求（HTTP ${status}）。`,
      hint: '请检查服务地址与账号状态，或稍后再试。',
      ...(settings === undefined ? {} : { nextAction: settings }),
    }
  }

  return {
    category: 'provider-unavailable',
    retryable: false,
    message: `${service}返回了异常响应（HTTP ${status}）。`,
    hint: '请检查服务地址后重试。',
    ...(settings === undefined ? {} : { nextAction: settings }),
  }
}

function httpStatusOf(error: unknown): number | undefined {
  if (error === null || typeof error !== 'object') return undefined
  const record = error as {
    status?: unknown
    statusCode?: unknown
    response?: { status?: unknown }
    cause?: { status?: unknown; statusCode?: unknown }
  }
  const candidates = [
    record.status,
    record.statusCode,
    record.response?.status,
    record.cause?.status,
    record.cause?.statusCode,
  ]
  for (const candidate of candidates) {
    if (typeof candidate === 'number' && Number.isInteger(candidate) && candidate >= 100 && candidate <= 599) {
      return candidate
    }
  }
  return undefined
}

export interface IngestErrorFallback {
  category?: ErrorCategory
  message?: string
  retryable?: boolean
  nextAction?: NextAction
}

function defaultHint(category: ErrorCategory, retryable: boolean): string | undefined {
  switch (category) {
    case 'network':
      return '请检查网络连接后重试。'
    case 'internal':
      return '请稍后重试；如果反复失败，请查看插件日志。'
    case 'provider-unavailable':
    case 'rate-limited':
      return retryable ? '请稍后重试。' : undefined
    default:
      return retryable ? '请稍后重试。' : undefined
  }
}

/**
 * Normalize any thrown value into an `IngestError`.
 * - existing IngestError: returned as is;
 * - AbortError/TimeoutError: network, retryable, "请求超时或被取消";
 * - errors carrying an HTTP status: mapped with classifyHttpStatus;
 * - everything else: the caller-provided fallback (or internal/generic).
 */
export function toIngestError(error: unknown, fallback: IngestErrorFallback = {}): IngestError {
  if (error instanceof IngestError) return error

  const technical = safeTechnical(
    error instanceof Error ? `${error.name}: ${error.message}` : error,
  )

  if (isAbortLike(error)) {
    return new IngestError('请求超时或被取消', {
      category: 'network',
      retryable: true,
      hint: '请检查网络连接后重试。',
      nextAction: 'retry',
      technical,
      cause: error,
    })
  }

  const status = httpStatusOf(error)
  if (status !== undefined) {
    const classified = classifyHttpStatus(status)
    return new IngestError(classified.message, {
      category: classified.category,
      retryable: classified.retryable,
      hint: classified.hint,
      nextAction: classified.nextAction ?? fallback.nextAction,
      technical: technical ?? `HTTP ${status}`,
      status,
      cause: error,
    })
  }

  const category = fallback.category ?? 'internal'
  const retryable = fallback.retryable ?? false
  const message = fallback.message ?? '处理时发生意外错误，请稍后重试。'
  return new IngestError(message, {
    category,
    retryable,
    hint: defaultHint(category, retryable),
    nextAction: fallback.nextAction ?? (retryable ? 'retry' : undefined),
    technical: technical ?? (typeof error === 'string' ? error : undefined),
    cause: error,
  })
}

/** Build the shared `Failure` shape for persistence and UI display. */
export function failureFromError(error: unknown, now: string = new Date().toISOString()): Failure {
  const ingestError = toIngestError(error)
  const failure: Failure = {
    category: ingestError.category,
    message: ingestError.message,
    retryable: ingestError.retryable,
    at: now,
  }
  if (ingestError.hint !== undefined) failure.hint = ingestError.hint
  if (ingestError.nextAction !== undefined) failure.nextAction = ingestError.nextAction
  if (ingestError.technical !== undefined) failure.technical = ingestError.technical
  return failure
}
