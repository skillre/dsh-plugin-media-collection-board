// @vitest-environment jsdom
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { CollectionApi } from '../src/client/api.js'
import type { ClientContext } from '../src/client/contracts.js'
import type { ConversationLink } from '../src/types.js'
import { ConversationReturnButton } from '../src/client/return-button.js'
import { clearBoardIntent, consumeBoardIntent } from '../src/client/nav.js'

function linkFor(sessionId: string, entryId: string, title: string): ConversationLink {
  return {
    id: `link-${sessionId}`,
    sessionId,
    scope: { kind: 'entry', entryId },
    title,
    createdAt: '2026-12-14T13:00:00.000Z',
    lastOpenedAt: '2026-12-14T13:00:00.000Z',
  }
}

function makeApi(getLink: (sessionId: string) => Promise<{ link: ConversationLink | null }>): CollectionApi {
  return { getConversationLink: vi.fn(getLink) } as unknown as CollectionApi
}

function makeContext(selectPanel: (panelId: string | null) => void = vi.fn()): ClientContext {
  return { layout: { selectPanel } } as unknown as ClientContext
}

describe('conversation header return entry', () => {
  beforeEach(() => clearBoardIntent())
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('renders nothing for an unlinked conversation', async () => {
    const api = makeApi(async () => ({ link: null }))
    const { container } = render(<ConversationReturnButton api={api} ctx={makeContext()} sessionId="s-none" />)
    await waitFor(() => expect(api.getConversationLink).toHaveBeenCalledWith('s-none'))
    expect(container.firstChild).toBeNull()
  })

  it('renders one compact header button and navigates back to the linked entry', async () => {
    const selectPanel = vi.fn()
    const api = makeApi(async () => ({ link: linkFor('s1', 'e1', '分析 · 测试视频') }))
    const { container } = render(
      <ConversationReturnButton api={api} ctx={makeContext(selectPanel)} sessionId="s1" />,
    )
    const button = await screen.findByRole('button', { name: '返回收藏看板：分析 · 测试视频' })
    expect(button.getAttribute('title')).toBe('返回收藏看板 · 分析 · 测试视频')
    expect(container.querySelector('.mcb-dock')).toBeNull()
    expect(container.querySelectorAll('button')).toHaveLength(1)
    expect(button.textContent).toBe('')

    fireEvent.click(button)
    expect(selectPanel).toHaveBeenCalledWith('media-collection-board')
    expect(consumeBoardIntent()).toMatchObject({ entryId: 'e1' })
  })

  it('restores the collection scope for a range-linked conversation', async () => {
    const link: ConversationLink = {
      id: 'link-range',
      sessionId: 's-range',
      scope: { kind: 'collection', scope: { kind: 'category', categoryId: 'cat1' } },
      title: '问这份收藏 · 商业观察',
      createdAt: '2026-12-14T13:00:00.000Z',
      lastOpenedAt: '2026-12-14T13:00:00.000Z',
    }
    const api = makeApi(async () => ({ link }))
    render(<ConversationReturnButton api={api} ctx={makeContext()} sessionId="s-range" />)
    fireEvent.click(await screen.findByRole('button', { name: '返回收藏看板：问这份收藏 · 商业观察' }))
    expect(consumeBoardIntent()).toMatchObject({ scope: { kind: 'category', categoryId: 'cat1' } })
  })

  it('never shows the previous session link while a new session is loading', async () => {
    let resolveSecond!: (value: { link: ConversationLink | null }) => void
    const second = new Promise<{ link: ConversationLink | null }>((resolve) => {
      resolveSecond = resolve
    })
    const api = makeApi((sessionId) =>
      sessionId === 's1'
        ? Promise.resolve({ link: linkFor('s1', 'e1', '会话一') })
        : second,
    )
    const ctx = makeContext()
    const { rerender } = render(<ConversationReturnButton api={api} ctx={ctx} sessionId="s1" />)
    await screen.findByRole('button', { name: '返回收藏看板：会话一' })

    rerender(<ConversationReturnButton api={api} ctx={ctx} sessionId="s2" />)
    await waitFor(() => expect(screen.queryByRole('button', { name: /会话一/ })).toBeNull())
    expect(screen.queryByRole('button', { name: /返回收藏看板/ })).toBeNull()

    resolveSecond({ link: linkFor('s2', 'e2', '会话二') })
    const next = await screen.findByRole('button', { name: '返回收藏看板：会话二' })
    fireEvent.click(next)
    expect(consumeBoardIntent()).toMatchObject({ entryId: 'e2' })
  })

  it('retries a failed lookup on window focus', async () => {
    const getLink = vi
      .fn<(sessionId: string) => Promise<{ link: ConversationLink | null }>>()
      .mockRejectedValueOnce(new Error('temporary'))
      .mockResolvedValueOnce({ link: linkFor('s1', 'e1', '重试成功') })
    const api = makeApi(getLink as never)
    render(<ConversationReturnButton api={api} ctx={makeContext()} sessionId="s1" />)
    await waitFor(() => expect(getLink).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('button', { name: /重试成功/ })).toBeNull()
    fireEvent(window, new Event('focus'))
    await screen.findByRole('button', { name: '返回收藏看板：重试成功' })
    expect(getLink).toHaveBeenCalledTimes(2)
  })
})

