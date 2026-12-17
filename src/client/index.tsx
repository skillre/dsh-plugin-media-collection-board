/**
 * Client entry of the media collection board.
 *
 * Registers three surfaces on the plugin's own Fiber:
 * - `sidebar.panellist` — the left-sidebar entry (a list slot);
 * - `main` — the board page keyed by the same panel id;
 * - `conversation.session.header.utilities` — a compact return icon, rendered
 *   only when the current DSH session is linked to a collection entry / range.
 *
 * The module imports nothing but `react` from the browser module table; every
 * relative import is bundled by `scripts/build-client.mjs`. All registrations
 * live in `ctx.effect` so unloading the plugin disposes them.
 */

import React from 'react'
import type { ClientContext, ConversationHeaderUtilityProps, Disposer } from './contracts.js'
import { PANEL_ID } from '../types.js'
import { createApi } from './api.js'
import { BoardPage } from './board.js'
import { ConversationReturnButton } from './return-button.js'
import { IconCardBookmark } from './icons.js'

/** Services this module cannot run without. */
export const inject = ['slots', 'locale', 'connection']

const NS = 'media-collection-board'
const SIDEBAR_SLOT = 'sidebar.panellist'
const MAIN_SLOT = 'main'
const RETURN_SLOT = 'conversation.session.header.utilities'
const RETURN_ID = 'media-collection-return'

const DICTIONARIES: Record<string, Record<string, string>> = {
  zh: {
    nav: '收藏看板',
    dockTitle: '来源资料卡',
  },
  en: {
    nav: 'Media Collection',
    dockTitle: 'Source card',
  },
}

/** Sidebar entry glyph: a portrait card with a bookmark notch, 17px line art. */
export function SidebarGlyph(): React.ReactElement {
  return <IconCardBookmark size={17} />
}

export function apply(ctx: ClientContext): void {
  const lifetime = new AbortController()
  let t: (key: string) => string = (key) => (key === 'nav' ? '收藏看板' : key)
  try {
    const bound = ctx.locale.bind(NS)
    if (typeof bound === 'function') t = bound
  } catch {
    // keep the readable fallback
  }
  const api = createApi(ctx.connection, lifetime.signal)

  // Dictionary + lifetime belong to one Fiber effect so a failure while
  // binding can never strand a registration.
  ctx.effect(() => {
    let disposeDictionary: Disposer | undefined
    try {
      disposeDictionary = ctx.locale.register(NS, {
        zh: { ...DICTIONARIES.zh },
        en: { ...DICTIONARIES.en },
      })
    } catch {
      // A stale bundle generation may already hold the namespace; degrade to key text.
    }
    return () => {
      lifetime.abort()
      try {
        disposeDictionary?.()
      } catch {
        // The Fiber may already have collected the dictionary.
      }
    }
  }, 'media-collection-board client lifetime')

  ctx.effect(
    () =>
      ctx.slots.inject(SIDEBAR_SLOT, () =>
        ctx.slots.register(
          { name: SIDEBAR_SLOT, id: PANEL_ID, order: 40, label: () => t('nav') },
          SidebarGlyph,
        ),
      ),
    'media-collection-board sidebar entry',
  )

  ctx.effect(
    () =>
      ctx.slots.inject(MAIN_SLOT, () =>
        ctx.slots.register({ name: MAIN_SLOT, key: PANEL_ID }, () => <BoardPage api={api} ctx={ctx} />),
      ),
    'media-collection-board board page',
  )

  ctx.effect(
    () =>
      ctx.slots.inject(RETURN_SLOT, () =>
        ctx.slots.register(
          { name: RETURN_SLOT, id: RETURN_ID, order: 20 },
          (headerProps: ConversationHeaderUtilityProps) => (
            <ConversationReturnButton api={api} ctx={ctx} sessionId={headerProps?.sessionId} />
          ),
        ),
      ),
    'media-collection-board conversation header return',
  )
}
