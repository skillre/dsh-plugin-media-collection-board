/**
 * Tiny module-level navigation intent store shared by the conversation dock
 * card and the board page. The dock lives in a different slot tree than `main`,
 * so a plain DOM event or this store is the only channel between them.
 */

export interface BoardNavIntent {
  /** Entry to open on the board; omitted = just show the board. */
  entryId?: string
  nonce: number
}

let pending: BoardNavIntent | null = null
let sequence = 0
const listeners = new Set<(intent: BoardNavIntent) => void>()

export function navigateToBoard(intent: { entryId?: string } = {}): BoardNavIntent {
  const next: BoardNavIntent = { ...(intent.entryId ? { entryId: intent.entryId } : {}), nonce: ++sequence }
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
