/**
 * Small shared helpers for the ingest layer (timeouts, abort composition).
 * Network calls are always injected through `fetchImpl` so tests never touch
 * the real network.
 */

/** Compose an optional caller signal with a per-request timeout signal. */
export function withTimeout(signal: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const ms = Number.isFinite(timeoutMs) ? Math.max(0, Math.floor(timeoutMs)) : 0
  const timeout = AbortSignal.timeout(ms)
  return signal === undefined ? timeout : AbortSignal.any([signal, timeout])
}

/** True when a thrown value looks like a fetch/auth abort timeout. */
export function isAbortLike(error: unknown): boolean {
  if (error === null || typeof error !== 'object') return false
  const record = error as { name?: unknown; code?: unknown; cause?: unknown }
  const names = new Set<string>()
  const codes = new Set<string>()
  if (typeof record.name === 'string') names.add(record.name)
  if (typeof record.code === 'string') codes.add(record.code)
  if (record.cause !== null && typeof record.cause === 'object') {
    const cause = record.cause as { name?: unknown; code?: unknown }
    if (typeof cause.name === 'string') names.add(cause.name)
    if (typeof cause.code === 'string') codes.add(cause.code)
  }
  if (names.has('AbortError') || names.has('TimeoutError')) return true
  return (
    codes.has('ABORT_ERR') ||
    codes.has('ETIMEDOUT') ||
    codes.has('UND_ERR_CONNECT_TIMEOUT') ||
    codes.has('UND_ERR_HEADERS_TIMEOUT') ||
    codes.has('UND_ERR_BODY_TIMEOUT') ||
    codes.has('UND_ERR_ABORTED')
  )
}
