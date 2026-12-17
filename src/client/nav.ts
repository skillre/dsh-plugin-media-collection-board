/**
 * Tiny module-level navigation intent store shared by the conversation header
 * entry and the board page. The header lives in a different slot tree than
 * `main`, so a plain DOM event or this store is the only channel between them.
 */

import type { CollectionScope } from '../types.js'

export interface BoardNavIntent {
  /** Entry to open on the board; omitted = just show the board. */
  entryId?: string
  /** Collection scope to restore for a linked range conversation. */
  scope?: CollectionScope
  nonce: number
}

let pending: BoardNavIntent | null = null
let sequence = 0
const listeners = new Set<(intent: BoardNavIntent) => void>()

export function navigateToBoard(intent: { entryId?: string; scope?: CollectionScope } = {}): BoardNavIntent {
  const next: BoardNavIntent = {
    ...(intent.entryId ? { entryId: intent.entryId } : {}),
    ...(intent.scope ? { scope: intent.scope } : {}),
    nonce: ++sequence,
  }
  pending = next
  for (const listener of [...listeners]) {
    try {
      listener(next)
    } catch {
      // A broken subscriber must not block the others.
    }
  }
  return next
}

/** Take (and clear) the pending intent, if any. */
export function consumeBoardIntent(): BoardNavIntent | null {
  const current = pending
  pending = null
  return current
}

export function subscribeBoardIntent(listener: (intent: BoardNavIntent) => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function clearBoardIntent(): void {
  pending = null
}
