/**
 * Structural mirrors of the DSH Client contracts this bundle consumes.
 *
 * Queried from the live runtime with cordis_inspect on 2026-12-14:
 * - `ctx.slots` (`slots`): `inject(key, callback)` waits for a slot declaration,
 *   `register(options, component)` registers one entry through the caller's Fiber.
 * - `sidebar.panellist` is a list slot; `main` is a keyed slot whose entry is
 *   selected by the sidebar registration's id through `ctx.layout.selectPanel`.
 * - `ctx.locale`: `register(ns, { zh, en })`, `bind(ns)`, `subscribe(listener)`.
 * - `ctx.connection`: `rpc.call(channel, endpoint, payload, signal)` resolving
 *   `{ ok: true, value } | { ok: false, error }`.
 * - `ctx.sessions`: `create(opts?)`, `using(target, options, op)`; a retained
 *   SessionReference exposes `binding.session.prompt(content, mode)`.
 * - `ctx.uiWorkspace.openSession(sessionId)` selects a native conversation.
 * - `ctx.layout.selectPanel(id)` switches the main panel.
 * - `conversation.input.dock` is a list slot with session scope; its owner props
 *   include `sessionId` and `useSession`.
 *
 * The bundles never import Harness Client packages; these local interfaces are
 * the whole dependency surface. A mismatch degrades the feature, never the
 * whole slot tree.
 */

import type { ComponentType, ReactNode } from 'react'

export type Disposer = () => void

export interface SlotRegisterOptions {
  readonly name: string
  readonly id?: string
  readonly key?: string
  readonly order?: number
  readonly label?: string | (() => string)
}

export interface SlotsLike {
  inject(slot: string, callback: () => Disposer | readonly Disposer[]): Disposer
  register<P>(options: SlotRegisterOptions, component: ComponentType<P> | ((props: P) => ReactNode)): Disposer
}

export interface ClientLocaleSnapshot {
  readonly active: string
  readonly locales: readonly { readonly id: string }[]
  readonly revision: number
}

export interface ClientLocaleLike {
  getSnapshot(): ClientLocaleSnapshot
  subscribe(listener: () => void): Disposer
  register(namespace: string, locales: Record<string, Record<string, string>>): Disposer
  bind(namespace: string): (key: string, params?: Record<string, string | number>) => string
}

export type RpcResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: { readonly code: string; readonly message: string; readonly details: Record<string, unknown> } }

export interface ClientConnectionLike {
  readonly rpc: {
    call<T>(channel: string, endpoint: string, payload: unknown, signal?: AbortSignal): Promise<RpcResult<T>>
  }
}

export type SessionPromptPart = { readonly type: 'text'; readonly text: string }

export interface NativeSessionLike {
  prompt(
    content: readonly SessionPromptPart[],
    mode: 'queue' | 'steer',
    signal?: AbortSignal,
  ): Promise<RpcResult<{ accepted: true }>>
}

export interface SessionReferenceLike {
  readonly sessionId: string
  readonly ready: Promise<unknown>
  readonly binding: { readonly session: NativeSessionLike }
  release(): void
}

export interface SessionsLike {
  create(opts?: { workspaceId?: string; cwd?: string; sessionId?: string; agentPreset?: string }): Promise<string>
  using<T>(
    target: string,
    options: { readonly source: string; readonly signal?: AbortSignal },
    operation: (reference: SessionReferenceLike) => T | Promise<T>,
  ): Promise<T>
}

export interface UiWorkspaceLike {
  openSession(target: string): void
}

export interface LayoutLike {
  selectPanel(panelId: string | null): void
}

export interface ClientContext {
  readonly slots: SlotsLike
  readonly locale: ClientLocaleLike
  readonly connection: ClientConnectionLike
  /** Optional native-conversation services; absent degrades to copying a card. */
  readonly sessions?: SessionsLike
  readonly uiWorkspace?: UiWorkspaceLike
  readonly layout?: LayoutLike
  /** Cordis optional-service read; the structural surface above is preferred. */
  get?(key: string): unknown
  effect(callback: () => Disposer | void, label?: string): Disposer
}

/** Props the shell passes to a `conversation.input.dock` entry (subset we use). */
export interface ConversationDockProps {
  readonly sessionId?: string
  readonly useSession?: <T>(selector: (value: { readonly running?: boolean; readonly openState?: string }) => T) => T
  readonly useSessions?: unknown
}
