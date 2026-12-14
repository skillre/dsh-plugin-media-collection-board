import { describe, expect, it, vi } from 'vitest'
import {
  DOUYIN_ENDPOINTS,
  DOUYIN_DESKTOP_USER_AGENT,
  DOUYIN_MOBILE_USER_AGENT,
  DouyinCreatorLinkError,
  creatorIdFromDouyinUrl,
  fetchDouyinTtwid,
  parseDouyinSharePage,
  resolveDouyinVideo,
  videoIdFromDouyinUrl,
  type DouyinVideoInfo,
} from '../src/ingest/douyin.js'
import {
  IngestError,
  classifyHttpStatus,
  failureFromError,
  redactSecrets,
  toIngestError,
} from '../src/ingest/errors.js'

const VIDEO_ID = '7123456789012345678'

function loaderDataFor(
  item: Record<string, unknown>,
  key: string = 'video_(id)/page',
): Record<string, unknown> {
  return { loaderData: { [key]: { videoInfoRes: { item_list: [item] } } } }
}

function shareHtml(data: unknown): string {
  return `<!doctype html><html><body><script>window._ROUTER_DATA = ${JSON.stringify(data)}</script></body></html>`
}

function fullItem(): Record<string, unknown> {
  return {
    aweme_id: VIDEO_ID,
    desc: '  一条测试视频标题  ',
    author: { nickname: '测试作者' },
    create_time: 1700000000,
    video: {
      play_addr: {
        url_list: [
          'https://aweme.snssdk.com/aweme/v1/playwm/?video_id=abc123&ratio=720p',
        ],
      },
      cover: { url_list: ['https://p3.douyinpic.com/cover.jpeg'] },
      origin_cover: { url_list: ['https://p3.douyinpic.com/origin.jpeg'] },
      duration: 15300,
    },
  }
}

interface FakeResponseInit {
  status?: number
  url?: string
  text?: string
  headers?: Headers
  jsonData?: unknown
}

function fakeResponse(init: FakeResponseInit = {}): Response {
  const status = init.status ?? 200
  const payload = init.text ?? ''
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: '',
    url: init.url ?? '',
    headers: init.headers ?? new Headers(),
    body: null,
    text: async () => payload,
    json: async () => ('jsonData' in init ? init.jsonData : JSON.parse(payload || 'null')),
    arrayBuffer: async () => new TextEncoder().encode(payload).buffer,
  } as unknown as Response
}

function catchSync(fn: () => unknown): IngestError {
  try {
    fn()
  } catch (error) {
    expect(error).toBeInstanceOf(IngestError)
    return error as IngestError
  }
  throw new Error('expected function to throw')
}

async function catchAsync(promise: Promise<unknown>): Promise<IngestError> {
  try {
    await promise
  } catch (error) {
    expect(error).toBeInstanceOf(IngestError)
    return error as IngestError
  }
  throw new Error('expected promise to reject')
}

describe('videoIdFromDouyinUrl', () => {
  it('recognizes direct Douyin video and share URLs', () => {
    expect(videoIdFromDouyinUrl(`https://www.douyin.com/video/${VIDEO_ID}`)).toBe(VIDEO_ID)
    expect(videoIdFromDouyinUrl(`https://www.douyin.com/video/${VIDEO_ID}?previous_page=app`)).toBe(
      VIDEO_ID,
    )
    expect(videoIdFromDouyinUrl(`https://www.iesdouyin.com/share/video/${VIDEO_ID}/?region=CN`)).toBe(
      VIDEO_ID,
    )
    expect(videoIdFromDouyinUrl(`https://m.douyin.com/share/video/${VIDEO_ID}`)).toBe(VIDEO_ID)
    expect(videoIdFromDouyinUrl(`www.douyin.com/video/${VIDEO_ID}`)).toBe(VIDEO_ID)
  })

  it('extracts a video URL embedded in Chinese share text', () => {
    const text = `6.12 复制打开抖音，看看作品 https://www.douyin.com/video/${VIDEO_ID}，太棒了！`
    expect(videoIdFromDouyinUrl(text)).toBe(VIDEO_ID)
  })

  it('never treats a short link code as a numeric id', () => {
    expect(videoIdFromDouyinUrl('https://v.douyin.com/iRNBho6u/')).toBeUndefined()
    expect(videoIdFromDouyinUrl('https://v.douyin.com/123456789/')).toBeUndefined()
    expect(videoIdFromDouyinUrl(`复制 https://v.douyin.com/iRNBho6u/ 打开抖音`)).toBeUndefined()
  })

  it('rejects profile links, non-Douyin hosts, and non-numeric ids', () => {
    expect(videoIdFromDouyinUrl('https://www.douyin.com/user/MS4wLjABAAAA')).toBeUndefined()
    expect(videoIdFromDouyinUrl(`https://example.com/video/${VIDEO_ID}`)).toBeUndefined()
    expect(videoIdFromDouyinUrl(`https://douyin.com.evil.test/video/${VIDEO_ID}`)).toBeUndefined()
    expect(videoIdFromDouyinUrl('https://www.douyin.com/video/abc')).toBeUndefined()
    expect(videoIdFromDouyinUrl('not a url at all')).toBeUndefined()
  })
})

describe('creatorIdFromDouyinUrl', () => {
  it('recognizes creator homepage URLs and the iesdouyin share page they redirect to', () => {
    const creatorId = 'MS4wLjABAAAAeAv7ypeNchnHFLFpuSqspLUnS-36Ih-_XoqlWEVCvjo'
    expect(creatorIdFromDouyinUrl(`https://www.douyin.com/user/${creatorId}?from=share`)).toBe(creatorId)
    expect(creatorIdFromDouyinUrl(`https://www.iesdouyin.com/share/user/${creatorId}?sec_uid=${creatorId}`)).toBe(
      creatorId,
    )
    expect(creatorIdFromDouyinUrl(`https://m.douyin.com/share/user/${creatorId}`)).toBe(creatorId)
  })

  it('does not treat video or non-Douyin URLs as creator homepages', () => {
    expect(creatorIdFromDouyinUrl(`https://www.douyin.com/video/${VIDEO_ID}`)).toBeUndefined()
    expect(creatorIdFromDouyinUrl('https://v.douyin.com/DkhoWdAPWWc/')).toBeUndefined()
    expect(creatorIdFromDouyinUrl(`https://example.com/share/user/${VIDEO_ID}`)).toBeUndefined()
  })
})

describe('parseDouyinSharePage', () => {
  it('parses title, author, video id, media url, cover, duration and published time', () => {
    const info = parseDouyinSharePage(shareHtml(loaderDataFor(fullItem())))
    expect(info.videoId).toBe(VIDEO_ID)
    expect(info.title).toBe('一条测试视频标题')
    expect(info.authorName).toBe('测试作者')
    expect(info.mediaUrl).toBe(
      'https://aweme.snssdk.com/aweme/v1/play/?video_id=abc123&ratio=720p',
    )
    expect(info.mediaUrl).not.toContain('playwm')
    expect(info.coverUrl).toBe('https://p3.douyinpic.com/cover.jpeg')
    expect(info.durationSeconds).toBe(15)
    expect(info.publishedAt).toBe(new Date(1700000000 * 1000).toISOString())
  })

  it('leaves missing metadata absent instead of inventing fields', () => {
    const item: Record<string, unknown> = {
      aweme_id: VIDEO_ID,
      video: { play_addr: { url_list: ['https://cdn.test/playwm/video.mp4'] } },
    }
    const info = parseDouyinSharePage(shareHtml(loaderDataFor(item)))
    expect(info).toEqual({
      videoId: VIDEO_ID,
      title: '',
      mediaUrl: 'https://cdn.test/play/video.mp4',
    } satisfies DouyinVideoInfo)
    expect('authorName' in info).toBe(false)
    expect('coverUrl' in info).toBe(false)
    expect('durationSeconds' in info).toBe(false)
    expect('publishedAt' in info).toBe(false)
  })

  it('falls back to author.name, origin_cover and top-level duration', () => {
    const item: Record<string, unknown> = {
      aweme_id: VIDEO_ID,
      desc: 'fallback',
      author: { nickname: '  ', name: '备用作者' },
      duration: 20500,
      video: {
        play_addr: { url_list: ['https://cdn.test/play/video.mp4'] },
        cover: { url_list: [] },
        origin_cover: { url_list: ['https://cdn.test/origin.jpeg'] },
      },
    }
    const info = parseDouyinSharePage(shareHtml(loaderDataFor(item)))
    expect(info.authorName).toBe('备用作者')
    expect(info.coverUrl).toBe('https://cdn.test/origin.jpeg')
    expect(info.durationSeconds).toBe(21)
  })

  it('uses dynamic_cover as the last cover fallback', () => {
    const item: Record<string, unknown> = {
      aweme_id: VIDEO_ID,
      video: {
        play_addr: { url_list: ['https://cdn.test/play/video.mp4'] },
        dynamic_cover: { url_list: ['https://cdn.test/dynamic.webp'] },
      },
    }
    expect(parseDouyinSharePage(shareHtml(loaderDataFor(item))).coverUrl).toBe(
      'https://cdn.test/dynamic.webp',
    )
  })

  it('falls back to note_(id)/page when no video page exists', () => {
    const info = parseDouyinSharePage(shareHtml(loaderDataFor(fullItem(), 'note_(id)/page')))
    expect(info.videoId).toBe(VIDEO_ID)
    expect(info.title).toBe('一条测试视频标题')
  })

  it('accepts any loaderData entry containing videoInfoRes', () => {
    const info = parseDouyinSharePage(shareHtml(loaderDataFor(fullItem(), 'some/other/page')))
    expect(info.videoId).toBe(VIDEO_ID)
    expect(info.mediaUrl).toContain('/play/')
  })

  it('prefers a video_(id)/page entry over an earlier note entry', () => {
    const noteItem = {
      aweme_id: '1111111111111111111',
      desc: 'note should not win',
      video: { play_addr: { url_list: ['https://cdn.test/play/note.mp4'] } },
    }
    const data = {
      loaderData: {
        'note_(id)/page': { videoInfoRes: { item_list: [noteItem] } },
        'video_(id)/page': { videoInfoRes: { item_list: [fullItem()] } },
      },
    }
    const info = parseDouyinSharePage(shareHtml(data))
    expect(info.videoId).toBe(VIDEO_ID)
    expect(info.mediaUrl).toContain('abc123')
  })

  it('throws parse-failed for missing or broken router data', () => {
    const cases = [
      '<html><body>no data here</body></html>',
      '<script>window._ROUTER_DATA = {broken json</script>',
      '<script>window._ROUTER_DATA = {"loaderData": {}}</script>',
      shareHtml({ loaderData: { 'video_(id)/page': { videoInfoRes: { item_list: [] } } } }),
      shareHtml(
        loaderDataFor({
          aweme_id: VIDEO_ID,
          desc: 'no media url',
          video: { cover: { url_list: ['https://cdn.test/c.jpeg'] } },
        }),
      ),
      '',
    ]
    for (const html of cases) {
      const error = catchSync(() => parseDouyinSharePage(html))
      expect(error.category).toBe('parse-failed')
      expect(error.retryable).toBe(false)
      expect(error.message).toBe('抖音分享页结构可能变了，暂时无法解析这条链接。')
      expect(error.hint).toContain('仅保存链接')
      expect(error.nextAction).toBe('settings-collection')
    }
  })

  it('is not confused by braces or </script> inside JSON strings', () => {
    const item = fullItem()
    item.desc = '标题里有 } 和 </script> 还有 { 符号'
    const info = parseDouyinSharePage(shareHtml(loaderDataFor(item)))
    expect(info.title).toBe('标题里有 } 和 </script> 还有 { 符号')
  })
})

function ttwidBody(): Record<string, unknown> {
  return {
    region: 'cn',
    aid: 1768,
    needFid: false,
    service: 'www.ixigua.com',
    migrate_info: { ticket: '', source: 'node' },
    cbUrlProtocol: 'https',
    union: true,
  }
}

describe('fetchDouyinTtwid', () => {
  it('POSTs the registration body and reads ttwid from getSetCookie', async () => {
    const calls: { url: string; init?: RequestInit }[] = []
    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(input), init })
      const headers = {
        getSetCookie: () => ['other=1; Path=/', 'ttwid=ttwid-value-123; Path=/; HttpOnly'],
        get: () => null,
      } as unknown as Headers
      return fakeResponse({ headers })
    }) as unknown as typeof fetch

    const value = await fetchDouyinTtwid({ fetchImpl })
    expect(value).toBe('ttwid-value-123')
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe(DOUYIN_ENDPOINTS.ttwid)
    expect(calls[0].init?.method).toBe('POST')
    expect(JSON.parse(String(calls[0].init?.body))).toEqual(ttwidBody())
    expect((calls[0].init?.headers as Record<string, string>)['Content-Type']).toBe(
      'application/json',
    )
  })

  it('falls back to headers.get("set-cookie") when getSetCookie is absent', async () => {
    const fetchImpl = vi.fn(async () => {
      const headers = {
        get: (name: string) =>
          name.toLowerCase() === 'set-cookie' ? 'foo=bar; Path=/, ttwid=combo-token; Path=/' : null,
      } as unknown as Headers
      return fakeResponse({ headers })
    }) as unknown as typeof fetch
    const value = await fetchDouyinTtwid({ fetchImpl })
    expect(value).toBe('combo-token')
  })

  it('returns undefined on network failure or when no ttwid cookie is present', async () => {
    const failing = vi.fn(async () => {
      throw new TypeError('fetch failed')
    }) as unknown as typeof fetch
    await expect(fetchDouyinTtwid({ fetchImpl: failing })).resolves.toBeUndefined()

    const noCookie = vi.fn(async () =>
      fakeResponse({ headers: new Headers({ 'set-cookie': 'session=abc; Path=/' }) }),
    ) as unknown as typeof fetch
    await expect(fetchDouyinTtwid({ fetchImpl: noCookie })).resolves.toBeUndefined()
  })
})

describe('resolveDouyinVideo', () => {
  it('resolves a direct video URL via the share page with mobile headers and cookie', async () => {
    const calls: { url: string; init?: RequestInit }[] = []
    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(input), init })
      return fakeResponse({ text: shareHtml(loaderDataFor(fullItem())) })
    }) as unknown as typeof fetch

    const info = await resolveDouyinVideo(`https://www.douyin.com/video/${VIDEO_ID}`, {
      fetchImpl,
      ttwid: 'ttwid-test',
    })
    expect(info.videoId).toBe(VIDEO_ID)
    expect(info.title).toBe('一条测试视频标题')
    expect(info.authorName).toBe('测试作者')
    expect(info.mediaUrl).toContain('/play/?video_id=abc123')

    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe(DOUYIN_ENDPOINTS.share(VIDEO_ID))
    expect(calls[0].init?.method).toBe('GET')
    const headers = calls[0].init?.headers as Record<string, string>
    expect(headers['User-Agent']).toBe(DOUYIN_MOBILE_USER_AGENT)
    expect(headers['Cookie']).toBe('ttwid=ttwid-test')
    expect(calls[0].init?.signal).toBeInstanceOf(AbortSignal)
  })

  it('uses the desktop user agent when mobile is false', async () => {
    const calls: RequestInit[] = []
    const fetchImpl = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      calls.push(init ?? {})
      return fakeResponse({ text: shareHtml(loaderDataFor(fullItem())) })
    }) as unknown as typeof fetch
    await resolveDouyinVideo(`https://www.douyin.com/video/${VIDEO_ID}`, {
      fetchImpl,
      ttwid: 'x',
      mobile: false,
    })
    expect((calls[0].headers as Record<string, string>)['User-Agent']).toBe(
      DOUYIN_DESKTOP_USER_AGENT,
    )
  })

  it('registers ttwid, follows a short link, then parses the share page', async () => {
    const calls: { url: string; init?: RequestInit }[] = []
    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input)
      calls.push({ url, init })
      if (url === DOUYIN_ENDPOINTS.ttwid) {
        const headers = {
          getSetCookie: () => ['ttwid=tt-from-register; Path=/; HttpOnly'],
          get: () => null,
        } as unknown as Headers
        return fakeResponse({ headers })
      }
      if (url === 'https://v.douyin.com/abc123/') {
        return fakeResponse({
          url: `https://www.iesdouyin.com/share/video/${VIDEO_ID}/?region=CN`,
        })
      }
      if (url === DOUYIN_ENDPOINTS.share(VIDEO_ID)) {
        return fakeResponse({ text: shareHtml(loaderDataFor(fullItem())) })
      }
      throw new Error(`unexpected fetch ${url}`)
    }) as unknown as typeof fetch

    const info = await resolveDouyinVideo(
      `7.92 复制打开抖音，看看作品 https://v.douyin.com/abc123/ 一定打开`,
      { fetchImpl },
    )
    expect(info.videoId).toBe(VIDEO_ID)
    expect(calls.map((call) => call.url)).toEqual([
      DOUYIN_ENDPOINTS.ttwid,
      'https://v.douyin.com/abc123/',
      DOUYIN_ENDPOINTS.share(VIDEO_ID),
    ])
    expect(calls[0].init?.method).toBe('POST')
    expect(calls[1].init?.redirect).toBe('follow')
    expect((calls[1].init?.headers as Record<string, string>)['Cookie']).toBe(
      'ttwid=tt-from-register',
    )
    expect((calls[2].init?.headers as Record<string, string>)['Cookie']).toBe(
      'ttwid=tt-from-register',
    )
  })

  it('extracts a numeric id from the last path segment of the final short-link URL', async () => {
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      if (url === 'https://v.douyin.com/xyz/') {
        return fakeResponse({ url: `https://www.iesdouyin.com/${VIDEO_ID}?from=short` })
      }
      if (url === DOUYIN_ENDPOINTS.share(VIDEO_ID)) {
        return fakeResponse({ text: shareHtml(loaderDataFor({ ...fullItem(), aweme_id: undefined })) })
      }
      throw new Error(`unexpected fetch ${url}`)
    }) as unknown as typeof fetch

    const info = await resolveDouyinVideo('https://v.douyin.com/xyz/', {
      fetchImpl,
      ttwid: 'fixed',
    })
    // Parser couldn't know the id, so the resolver fills it from the URL.
    expect(info.videoId).toBe(VIDEO_ID)
  })

  it('keeps going without a ttwid cookie when registration fails', async () => {
    const calls: { url: string; init?: RequestInit }[] = []
    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input)
      calls.push({ url, init })
      if (url === DOUYIN_ENDPOINTS.ttwid) throw new TypeError('fetch failed')
      if (url === DOUYIN_ENDPOINTS.share(VIDEO_ID)) {
        return fakeResponse({ text: shareHtml(loaderDataFor(fullItem())) })
      }
      throw new Error(`unexpected fetch ${url}`)
    }) as unknown as typeof fetch

    const info = await resolveDouyinVideo(`https://www.douyin.com/video/${VIDEO_ID}`, {
      fetchImpl,
    })
    expect(info.videoId).toBe(VIDEO_ID)
    expect(calls.map((call) => call.url)).toEqual([
      DOUYIN_ENDPOINTS.ttwid,
      DOUYIN_ENDPOINTS.share(VIDEO_ID),
    ])
    expect((calls[1].init?.headers as Record<string, string>)['Cookie']).toBeUndefined()
  })

  it('rejects unrecognized links without calling fetch', async () => {
    const fetchImpl = vi.fn(async () => fakeResponse({})) as unknown as typeof fetch
    for (const input of [
      'https://example.com/video/123',
      'https://www.douyin.com/user/MS4wLjABAAAA',
      '',
      'just some text',
    ]) {
      const error = await catchAsync(resolveDouyinVideo(input, { fetchImpl, ttwid: 'x' }))
      expect(error.category).toBe('unrecognized')
      expect(error.retryable).toBe(false)
    }
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('maps HTTP 429 on the share page to rate-limited without retrying', async () => {
    const fetchImpl = vi.fn(async () => fakeResponse({ status: 429 })) as unknown as typeof fetch
    const error = await catchAsync(
      resolveDouyinVideo(`https://www.douyin.com/video/${VIDEO_ID}`, {
        fetchImpl,
        ttwid: 'fixed',
      }),
    )
    expect(error.category).toBe('rate-limited')
    expect(error.retryable).toBe(true)
    expect(error.status).toBe(429)
    expect(error.nextAction).toBe('retry')
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('maps HTTP 404 on the share page to content-unavailable', async () => {
    const fetchImpl = vi.fn(async () => fakeResponse({ status: 404 })) as unknown as typeof fetch
    const error = await catchAsync(
      resolveDouyinVideo(`https://www.douyin.com/video/${VIDEO_ID}`, {
        fetchImpl,
        ttwid: 'fixed',
      }),
    )
    expect(error.category).toBe('content-unavailable')
    expect(error.retryable).toBe(false)
    expect(error.status).toBe(404)
  })

  it('maps a short-link HTTP failure through status classification', async () => {
    const fetchImpl = vi.fn(async () => fakeResponse({ status: 503 })) as unknown as typeof fetch
    const error = await catchAsync(
      resolveDouyinVideo('https://v.douyin.com/abc/', { fetchImpl, ttwid: 'fixed' }),
    )
    expect(error.category).toBe('provider-unavailable')
    expect(error.retryable).toBe(true)
    expect(error.status).toBe(503)
  })

  it('throws parse-failed when a short link lands on an unknown page', async () => {
    const fetchImpl = vi.fn(async () =>
      fakeResponse({ url: 'https://www.douyin.com/discover' }),
    ) as unknown as typeof fetch
    const error = await catchAsync(
      resolveDouyinVideo('https://v.douyin.com/abc/', { fetchImpl, ttwid: 'fixed' }),
    )
    expect(error.category).toBe('parse-failed')
    expect(error.retryable).toBe(false)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('reports a short link to a creator homepage as an explicit unsupported link', async () => {
    const creatorId = 'MS4wLjABAAAAeAv7ypeNchnHFLFpuSqspLUnS-36Ih-_XoqlWEVCvjo'
    const finalUrl = `https://www.iesdouyin.com/share/user/${creatorId}?sec_uid=${creatorId}&utm_source=copy`
    const fetchImpl = vi.fn(async () =>
      fakeResponse({ url: finalUrl }),
    ) as unknown as typeof fetch
    const error = await catchAsync(
      resolveDouyinVideo(
        '5- 长按复制此条消息，打开抖音搜索，查看TA的更多作品。 https://v.douyin.com/DkhoWdAPWWc/ 5@3.com :8pm',
        { fetchImpl, ttwid: 'fixed' },
      ),
    )
    expect(error).toBeInstanceOf(DouyinCreatorLinkError)
    expect(error.category).toBe('unsupported')
    expect(error.retryable).toBe(false)
    expect(error.nextAction).toBe('add-content')
    expect(error.message).toContain('博主主页')
    expect(error.hint).toContain('视频')
    expect((error as DouyinCreatorLinkError).creatorId).toBe(creatorId)
    // Only the short-link hop; a creator page is not a broken video page.
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('maps network throws to a retryable network error', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('fetch failed')
    }) as unknown as typeof fetch
    const error = await catchAsync(
      resolveDouyinVideo(`https://www.douyin.com/video/${VIDEO_ID}`, {
        fetchImpl,
        ttwid: 'fixed',
      }),
    )
    expect(error.category).toBe('network')
    expect(error.retryable).toBe(true)
    expect(error.nextAction).toBe('retry')
  })

  it('maps a timeout to network "请求超时或被取消"', async () => {
    const fetchImpl = vi.fn(
      (_input: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(init.signal?.reason ?? new DOMException('aborted', 'AbortError'))
          })
        }),
    ) as unknown as typeof fetch
    const error = await catchAsync(
      resolveDouyinVideo(`https://www.douyin.com/video/${VIDEO_ID}`, {
        fetchImpl,
        ttwid: 'fixed',
        timeoutMs: 15,
      }),
    )
    expect(error.category).toBe('network')
    expect(error.retryable).toBe(true)
    expect(error.message).toBe('请求超时或被取消')
  })

  it('maps a caller abort to network and passes the composed signal to fetch', async () => {
    const controller = new AbortController()
    controller.abort()
    const fetchImpl = vi.fn(
      (_input: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          if (init?.signal?.aborted) {
            reject(init.signal.reason ?? new DOMException('aborted', 'AbortError'))
          }
        }),
    ) as unknown as typeof fetch
    const error = await catchAsync(
      resolveDouyinVideo(`https://www.douyin.com/video/${VIDEO_ID}`, {
        fetchImpl,
        ttwid: 'fixed',
        signal: controller.signal,
      }),
    )
    expect(error.category).toBe('network')
    expect(error.retryable).toBe(true)
    expect(error.message).toBe('请求超时或被取消')
  })

  it('propagates parse-failed for a broken share page', async () => {
    const fetchImpl = vi.fn(async () =>
      fakeResponse({ text: '<html><body>empty skeleton</body></html>' }),
    ) as unknown as typeof fetch
    const error = await catchAsync(
      resolveDouyinVideo(`https://www.douyin.com/video/${VIDEO_ID}`, {
        fetchImpl,
        ttwid: 'fixed',
      }),
    )
    expect(error.category).toBe('parse-failed')
  })
})

describe('IngestError helpers', () => {
  it('classifies HTTP statuses with actionable Chinese messages', () => {
    const auth = classifyHttpStatus(401, { service: '转写服务', feature: 'transcription' })
    expect(auth.category).toBe('auth-required')
    expect(auth.retryable).toBe(false)
    expect(auth.hint).toContain('设置')
    expect(auth.nextAction).toBe('settings-transcription')
    expect(auth.message).toContain('转写服务')
    expect(classifyHttpStatus(403).category).toBe('auth-required')

    for (const status of [404, 410]) {
      const result = classifyHttpStatus(status)
      expect(result.category).toBe('content-unavailable')
      expect(result.retryable).toBe(false)
    }

    const limited = classifyHttpStatus(429, { service: '抖音' })
    expect(limited.category).toBe('rate-limited')
    expect(limited.retryable).toBe(true)
    expect(limited.nextAction).toBe('retry')
    expect(limited.message).toContain('抖音')

    const quota = classifyHttpStatus(402, { feature: 'transcription' })
    expect(quota.category).toBe('quota-exceeded')
    expect(quota.retryable).toBe(false)
    expect(quota.nextAction).toBe('settings-transcription')

    for (const status of [500, 502, 503, 599]) {
      const result = classifyHttpStatus(status)
      expect(result.category).toBe('provider-unavailable')
      expect(result.retryable).toBe(true)
    }

    expect(classifyHttpStatus(400).category).toBe('invalid-request')
    expect(classifyHttpStatus(400).retryable).toBe(false)
    expect(classifyHttpStatus(418).category).toBe('provider-unavailable')
    expect(classifyHttpStatus(418).retryable).toBe(false)
    expect(classifyHttpStatus(429, { feature: 'collection' }).nextAction).toBe('retry')
  })

  it('normalizes AbortError / TimeoutError to retryable network errors', () => {
    const aborted = toIngestError(new DOMException('aborted', 'AbortError'))
    expect(aborted).toBeInstanceOf(IngestError)
    expect(aborted.category).toBe('network')
    expect(aborted.retryable).toBe(true)
    expect(aborted.message).toBe('请求超时或被取消')
    expect(aborted.nextAction).toBe('retry')

    const timedOut = toIngestError(new DOMException('timed out', 'TimeoutError'))
    expect(timedOut.category).toBe('network')
    expect(timedOut.retryable).toBe(true)
    expect(timedOut.message).toBe('请求超时或被取消')
  })

  it('maps errors carrying HTTP status and returns existing IngestError unchanged', () => {
    const original = new IngestError('自定义', {
      category: 'parse-failed',
      retryable: false,
      nextAction: 'settings-collection',
    })
    expect(toIngestError(original)).toBe(original)

    const limited = toIngestError(Object.assign(new Error('429'), { status: 429 }))
    expect(limited.category).toBe('rate-limited')
    expect(limited.retryable).toBe(true)
    expect(limited.status).toBe(429)

    const unavailable = toIngestError(Object.assign(new Error('down'), { statusCode: 503 }))
    expect(unavailable.category).toBe('provider-unavailable')
    expect(unavailable.retryable).toBe(true)
    expect(unavailable.status).toBe(503)

    const missing = toIngestError({ response: { status: 404 } })
    expect(missing.category).toBe('content-unavailable')
    expect(missing.retryable).toBe(false)
    expect(missing.status).toBe(404)
  })

  it('uses the fallback for unknown errors and keeps secrets out of technical', () => {
    const fallback = toIngestError(new Error('boom'), {
      category: 'parse-failed',
      message: '解析失败，请重试。',
      retryable: false,
      nextAction: 'settings-collection',
    })
    expect(fallback.category).toBe('parse-failed')
    expect(fallback.message).toBe('解析失败，请重试。')
    expect(fallback.retryable).toBe(false)
    expect(fallback.nextAction).toBe('settings-collection')
    expect(fallback.technical).toContain('boom')

    const other = toIngestError(new Error('boom'), {
      category: 'network',
      message: '网络错误',
      retryable: true,
      nextAction: 'retry',
    })
    expect(other.category).toBe('network')
    expect(other.retryable).toBe(true)
    expect(other.nextAction).toBe('retry')

    const generic = toIngestError(new Error('mystery'))
    expect(generic.category).toBe('internal')
    expect(generic.retryable).toBe(false)

    const leaky = toIngestError(
      new Error(
        'failed with Authorization: Bearer sk-supersecret-123456789 and https://api.test/x?api_key=topsecretvalue&x=1',
      ),
      { category: 'network', message: '网络错误', retryable: true, nextAction: 'retry' },
    )
    expect(leaky.technical).not.toContain('sk-supersecret')
    expect(leaky.technical).not.toContain('topsecretvalue')
    expect(JSON.stringify(leaky.technical)).not.toContain('supersecret')
    expect(redactSecrets('Cookie: ttwid=abc123; session=zzz')).not.toContain('abc123')
  })

  it('builds the shared Failure shape with the fixed timestamp', () => {
    const now = '2026-01-02T03:04:05.000Z'
    const failure = failureFromError(
      new IngestError('转写超时', {
        category: 'network',
        retryable: true,
        hint: '请稍后重试。',
        nextAction: 'retry',
        technical: 'TimeoutError: timed out',
      }),
      now,
    )
    expect(failure).toEqual({
      category: 'network',
      message: '转写超时',
      hint: '请稍后重试。',
      retryable: true,
      nextAction: 'retry',
      technical: 'TimeoutError: timed out',
      at: now,
    })

    const minimal = failureFromError(new Error('boom'), now)
    expect(minimal.at).toBe(now)
    expect(minimal.category).toBe('internal')
    expect('nextAction' in minimal).toBe(false)
    const leaked = failureFromError(
      Object.assign(new Error('bad token Bearer sk-abcdefghijklmnop'), { status: 401 }),
      now,
    )
    expect(leaked.category).toBe('auth-required')
    expect(leaked.technical ?? '').not.toContain('sk-abcdefghijklmnop')
  })
})
