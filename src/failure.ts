/**
 * Convert anything thrown into the shared plain-language Failure shape.
 * Never copies a credential; technical detail is clipped to a short tail.
 */

import type { ErrorCategory, Failure, NextAction } from './types.js'

const CATEGORIES: readonly ErrorCategory[] = [
  'unrecognized',
  'invalid-request',
  'unsupported',
  'auth-required',
  'rate-limited',
  'quota-exceeded',
  'network',
  'content-unavailable',
  'parse-failed',
  'dependency-missing',
  'provider-unavailable',
  'model-unavailable',
  'not-found',
  'conflict',
  'internal',
]

function asCategory(value: unknown): ErrorCategory | undefined {
  return typeof value === 'string' && (CATEGORIES as readonly string[]).includes(value)
    ? (value as ErrorCategory)
    : undefined
}

function asNextAction(value: unknown): NextAction | undefined {
  switch (value) {
    case 'retry':
    case 'settings-collection':
    case 'settings-transcription':
    case 'settings-models':
    case 'settings-environment':
    case 'open-dsh-models':
    case 'add-content':
    case 'none':
      return value
    default:
      return undefined
  }
}

function clip(value: unknown, max = 600): string | undefined {
  if (typeof value !== 'string' || value.trim() === '') return undefined
  const flat = value.replace(/\s+/g, ' ').trim()
  return flat.length > max ? `${flat.slice(0, max)}…` : flat
}

export function makeFailure(input: {
  category: ErrorCategory
  message: string
  retryable?: boolean
  hint?: string
  nextAction?: NextAction
  technical?: string
  at?: string
}): Failure {
  const failure: Failure = {
    category: input.category,
    message: input.message,
    retryable: input.retryable === true,
    at: input.at ?? new Date().toISOString(),
  }
  if (input.hint !== undefined) failure.hint = input.hint
  if (input.nextAction !== undefined) failure.nextAction = input.nextAction
  const technical = clip(input.technical)
  if (technical !== undefined) failure.technical = technical
  return failure
}

/** Duck-typed so Host and ingestion error classes do not need a shared base. */
export function failureOf(error: unknown, now: string = new Date().toISOString()): Failure {
  if (error !== null && typeof error === 'object') {
    const record = error as Record<string, unknown>
    const category = asCategory(record['category'])
    const name = typeof record['name'] === 'string' ? record['name'] : ''
    if (category !== undefined) {
      return makeFailure({
        category,
        message: typeof record['message'] === 'string' ? record['message'] : '操作未完成。',
        retryable: record['retryable'] === true,
        hint: typeof record['hint'] === 'string' ? record['hint'] : undefined,
        nextAction: asNextAction(record['nextAction']),
        technical: typeof record['technical'] === 'string' ? record['technical'] : undefined,
        at: now,
      })
    }
    if (name === 'AbortError') {
      return makeFailure({
        category: 'network',
        message: '操作已取消。',
        retryable: true,
        nextAction: 'retry',
        at: now,
      })
    }
  }
  const message = error instanceof Error ? error.message : String(error)
  return makeFailure({
    category: 'internal',
    message: '操作没有完成，请稍后重试。',
    retryable: true,
    nextAction: 'retry',
    technical: message,
    at: now,
  })
}
