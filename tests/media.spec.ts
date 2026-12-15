import type { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { access, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IngestError } from '../src/ingest/errors.js'
import {
  DEFAULT_DOWNLOAD_MAX_BYTES,
  checkFfmpeg,
  cleanDirectory,
  directoryStats,
  downloadMedia,
  ensureWritableDirectory,
  extractAudio,
  removePath,
  splitAudio,
} from '../src/ingest/media.js'

type SpawnFn = typeof spawn

interface FakeChildOptions {
  stdout?: string
  stderr?: string
  code?: number | null
  signal?: NodeJS.Signals | null
  error?: NodeJS.ErrnoException
  hang?: boolean
  onStart?: () => void | Promise<void>
}

interface SpawnCall {
  command: string
  args: string[]
}

interface FakeEmitter extends EventEmitter {
  stdout: EventEmitter
  stderr: EventEmitter
  kill: (signal?: string) => boolean
}

function makeFakeChild(options: FakeChildOptions, killed: NodeJS.Signals[]): ChildProcess {
  const emitter = new EventEmitter() as FakeEmitter
  emitter.stdout = new EventEmitter()
  emitter.stderr = new EventEmitter()
  emitter.kill = (signal?: string) => {
    killed.push((signal ?? 'SIGTERM') as NodeJS.Signals)
    return true
  }
  queueMicrotask(() => {
    void (async () => {
      try {
        if (options.onStart) await options.onStart()
      } catch (error) {
        emitter.emit('error', error)
        return
      }
      if (options.hang) return
      if (options.error !== undefined) {
        emitter.emit('error', options.error)
        return
      }
      if (options.stdout !== undefined) emitter.stdout.emit('data', Buffer.from(options.stdout))
      if (options.stderr !== undefined) emitter.stderr.emit('data', Buffer.from(options.stderr))
      emitter.emit('close', options.code === undefined ? 0 : options.code, options.signal ?? null)
    })()
  })
  return emitter as unknown as ChildProcess
}

function fakeSpawn(
  behaviour: FakeChildOptions | ((command: string, args: string[], killed: NodeJS.Signals[]) => FakeChildOptions) = {},
): { spawnImpl: SpawnFn; calls: SpawnCall[]; killed: NodeJS.Signals[] } {
  const calls: SpawnCall[] = []
  const killed: NodeJS.Signals[] = []
  const spawnImpl = ((command: string, args: readonly string[]) => {
    const argsCopy = [...args]
    calls.push({ command, args: argsCopy })
    const options = typeof behaviour === 'function' ? behaviour(command, argsCopy, killed) : behaviour
    return makeFakeChild(options, killed)
  }) as unknown as SpawnFn
  return { spawnImpl, calls, killed }
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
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

let tempDir: string

beforeEach(async () => {
  tempDir = await mkdtemp(join(tmpdir(), 'mcb-media-spec-'))
})

afterEach(async () => {
  await rm(tempDir, { recursive: true, force: true })
})

describe('checkFfmpeg', () => {
  it('reports the first version line on success', async () => {
    const fake = fakeSpawn({ stdout: '\nffmpeg version 7.1-test Copyright (c) 2000-2024\nbuilt with clang\n' })
    const result = await checkFfmpeg({ spawnImpl: fake.spawnImpl })
    expect(result).toEqual({ available: true, version: 'ffmpeg version 7.1-test Copyright (c) 2000-2024' })
    expect(fake.calls).toEqual([{ command: 'ffmpeg', args: ['-version'] }])
  })

  it('reports a missing ffmpeg on ENOENT without throwing', async () => {
    const error = Object.assign(new Error('spawn ffmpeg ENOENT'), { code: 'ENOENT' }) as NodeJS.ErrnoException
    const fake = fakeSpawn({ error })
    const result = await checkFfmpeg({ spawnImpl: fake.spawnImpl })
    expect(result.available).toBe(false)
    expect(result.message).toContain('未检测到 ffmpeg')
    expect(result.reason).toBe('missing')
    expect(result.version).toBeUndefined()
  })

  it('reports a non-zero exit as a found-but-broken ffmpeg with one diagnostic line', async () => {
    const fake = fakeSpawn({ code: 1, stderr: 'broken install' })
    const result = await checkFfmpeg({ spawnImpl: fake.spawnImpl })
    expect(result.available).toBe(false)
    expect(result.message).toContain('无法正常运行')
    expect(result.reason).toBe('broken')
    expect(result.technical).toBe('broken install')
  })

  it('times out and kills a hanging process', async () => {
    const fake = fakeSpawn({ hang: true })
    const result = await checkFfmpeg({ spawnImpl: fake.spawnImpl, timeoutMs: 15 })
    expect(result.available).toBe(false)
    expect(result.message).toContain('超时')
    expect(fake.killed).toContain('SIGKILL')
  })
})

describe('downloadMedia', () => {
  it('streams a successful response to disk with mobile browser headers', async () => {
    const payload = new TextEncoder().encode('0123456789abcdef')
    const calls: { url: string; init?: RequestInit }[] = []
    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(input), init })
      return new Response(payload, {
        status: 200,
        headers: { 'content-type': 'video/mp4', 'content-length': String(payload.length) },
      })
    }) as unknown as typeof fetch

    const dest = join(tempDir, 'nested', 'dir', 'video.mp4')
    const result = await downloadMedia('https://cdn.test/video.mp4', dest, { fetchImpl })
    expect(result).toEqual({ path: dest, bytes: payload.length })
    expect(await readFile(dest)).toEqual(Buffer.from(payload))

    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe('https://cdn.test/video.mp4')
    expect(calls[0].init?.method).toBe('GET')
    expect(calls[0].init?.redirect).toBe('follow')
    const headers = calls[0].init?.headers as Record<string, string>
    expect(headers['User-Agent']).toContain('iPhone')
    expect(headers['Accept']).toBe('*/*')
    expect(calls[0].init?.signal).toBeInstanceOf(AbortSignal)
  })

  it('handles a body-less response via arrayBuffer', async () => {
    const bytes = new Uint8Array([9, 8, 7, 6])
    const response = {
      ok: true,
      status: 200,
      headers: new Headers({ 'content-length': '4' }),
      body: null,
      arrayBuffer: async () => bytes.buffer,
    } as unknown as Response
    const fetchImpl = vi.fn(async () => response) as unknown as typeof fetch
    const dest = join(tempDir, 'direct.mp4')
    const result = await downloadMedia('https://cdn.test/direct.mp4', dest, { fetchImpl })
    expect(result).toEqual({ path: dest, bytes: 4 })
    expect(await readFile(dest)).toEqual(Buffer.from(bytes))
  })

  it('maps 404 to content-unavailable and leaves no file behind', async () => {
    const fetchImpl = vi.fn(async () => new Response('missing', { status: 404 })) as unknown as typeof fetch
    const dest = join(tempDir, 'missing.mp4')
    const error = await catchAsync(downloadMedia('https://cdn.test/missing.mp4', dest, { fetchImpl }))
    expect(error.category).toBe('content-unavailable')
    expect(error.retryable).toBe(false)
    expect(error.status).toBe(404)
    expect(await exists(dest)).toBe(false)
  })

  it('maps 429 to retryable rate-limited', async () => {
    const fetchImpl = vi.fn(async () => new Response('slow down', { status: 429 })) as unknown as typeof fetch
    const dest = join(tempDir, 'limited.mp4')
    const error = await catchAsync(downloadMedia('https://cdn.test/limited.mp4', dest, { fetchImpl }))
    expect(error.category).toBe('rate-limited')
    expect(error.retryable).toBe(true)
    expect(error.status).toBe(429)
    expect(error.nextAction).toBe('retry')
    expect(await exists(dest)).toBe(false)
  })

  it('maps network throws to a retryable network error', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('fetch failed')
    }) as unknown as typeof fetch
    const dest = join(tempDir, 'net.mp4')
    const error = await catchAsync(downloadMedia('https://cdn.test/net.mp4', dest, { fetchImpl }))
    expect(error.category).toBe('network')
    expect(error.retryable).toBe(true)
    expect(error.nextAction).toBe('retry')
    expect(await exists(dest)).toBe(false)
  })

  it('maps an aborted download to network "请求超时或被取消"', async () => {
    const controller = new AbortController()
    controller.abort()
    const fetchImpl = vi.fn(
      async (_input: string | URL | Request, init?: RequestInit) => {
        if (init?.signal?.aborted) {
          throw init.signal.reason ?? new DOMException('aborted', 'AbortError')
        }
        return new Response('unexpected', { status: 200 })
      },
    ) as unknown as typeof fetch
    const dest = join(tempDir, 'abort.mp4')
    const error = await catchAsync(
      downloadMedia('https://cdn.test/abort.mp4', dest, { fetchImpl, signal: controller.signal }),
    )
    expect(error.category).toBe('network')
    expect(error.retryable).toBe(true)
    expect(error.message).toBe('请求超时或被取消')
    expect(await exists(dest)).toBe(false)
  })

  it('enforces maxBytes on a streamed body and removes the partial file', async () => {
    const payload = new Uint8Array(100).fill(7)
    const fetchImpl = vi.fn(async () => new Response(payload, { status: 200 })) as unknown as typeof fetch
    const dest = join(tempDir, 'too-big.mp4')
    const error = await catchAsync(
      downloadMedia('https://cdn.test/big.mp4', dest, { fetchImpl, maxBytes: 10 }),
    )
    expect(error.category).toBe('provider-unavailable')
    expect(error.retryable).toBe(false)
    expect(error.message).toContain('视频文件过大')
    expect(error.technical).toBe('maxBytes=10')
    expect(await exists(dest)).toBe(false)
  })

  it('rejects early from Content-Length when the file exceeds maxBytes', async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(new Uint8Array(100), {
        status: 200,
        headers: { 'content-length': '100' },
      }),
    ) as unknown as typeof fetch
    const dest = join(tempDir, 'declared-big.mp4')
    const error = await catchAsync(
      downloadMedia('https://cdn.test/big2.mp4', dest, { fetchImpl, maxBytes: 10 }),
    )
    expect(error.category).toBe('provider-unavailable')
    expect(error.message).toContain('视频文件过大')
    expect(await exists(dest)).toBe(false)
  })

  it('cleans up a partial file when the stream fails mid-download', async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array([1, 2, 3]))
        controller.error(new Error('socket reset'))
      },
    })
    const fetchImpl = vi.fn(async () => new Response(stream, { status: 200 })) as unknown as typeof fetch
    const dest = join(tempDir, 'partial.mp4')
    const error = await catchAsync(
      downloadMedia('https://cdn.test/partial.mp4', dest, { fetchImpl }),
    )
    expect(error.category).toBe('network')
    expect(error.retryable).toBe(true)
    expect(error.message).toContain('下载中断')
    expect(await exists(dest)).toBe(false)
  })

  it('exports the 500MB default cap', () => {
    expect(DEFAULT_DOWNLOAD_MAX_BYTES).toBe(500 * 1024 * 1024)
  })
})

describe('extractAudio', () => {
  it('calls ffmpeg with the expected mp3 extraction arguments', async () => {
    const fake = fakeSpawn({ code: 0 })
    const videoPath = join(tempDir, 'video.mp4')
    const audioPath = join(tempDir, 'out', 'audio.mp3')
    const result = await extractAudio(videoPath, audioPath, { spawnImpl: fake.spawnImpl })
    expect(result).toEqual({ path: audioPath })
    expect(await exists(join(tempDir, 'out'))).toBe(true)
    expect(fake.calls).toEqual([
      {
        command: 'ffmpeg',
        args: [
          '-hide_banner',
          '-loglevel',
          'error',
          '-y',
          '-i',
          videoPath,
          '-vn',
          '-acodec',
          'libmp3lame',
          '-q:a',
          '4',
          audioPath,
        ],
      },
    ])
  })

  it('maps ENOENT to dependency-missing with an install hint', async () => {
    const enoent = Object.assign(new Error('spawn ffmpeg ENOENT'), { code: 'ENOENT' }) as NodeJS.ErrnoException
    const fake = fakeSpawn({ error: enoent })
    const error = await catchAsync(
      extractAudio('in.mp4', join(tempDir, 'out.mp3'), { spawnImpl: fake.spawnImpl }),
    )
    expect(error.category).toBe('dependency-missing')
    expect(error.retryable).toBe(false)
    expect(error.nextAction).toBe('settings-environment')
    expect(error.message).toContain('FFmpeg')
    expect(error.hint).toContain('PATH')
    expect(error.technical).toContain('ENOENT')
  })

  it('maps a synchronous spawn throw with ENOENT to dependency-missing too', async () => {
    const enoent = Object.assign(new Error('spawn ffmpeg ENOENT'), { code: 'ENOENT' }) as NodeJS.ErrnoException
    const spawnImpl = (() => {
      throw enoent
    }) as unknown as SpawnFn
    const error = await catchAsync(
      extractAudio('in.mp4', join(tempDir, 'out.mp3'), { spawnImpl }),
    )
    expect(error.category).toBe('dependency-missing')
  })

  it('surfaces the stderr tail (max 500 chars) as technical for non-zero exits', async () => {
    const marker = 'TAIL-marker'
    const stderr = `${'x'.repeat(700)}${marker}`
    const fake = fakeSpawn({ code: 1, stderr })
    const error = await catchAsync(
      extractAudio('in.mp4', join(tempDir, 'out.mp3'), { spawnImpl: fake.spawnImpl }),
    )
    expect(error.category).toBe('internal')
    expect(error.retryable).toBe(true)
    expect(error.nextAction).toBe('retry')
    expect(error.message).toContain('提取音频失败')
    expect(error.technical).toContain(marker)
    expect((error.technical ?? '').length).toBeLessThanOrEqual(500)
  })

  it('times out a hanging ffmpeg and kills it', async () => {
    const fake = fakeSpawn({ hang: true })
    const error = await catchAsync(
      extractAudio('in.mp4', join(tempDir, 'out.mp3'), {
        spawnImpl: fake.spawnImpl,
        timeoutMs: 15,
      }),
    )
    expect(error.category).toBe('internal')
    expect(error.retryable).toBe(true)
    expect(error.message).toContain('超时')
    expect(fake.killed).toContain('SIGKILL')
  })

  it('reports cancellation when the signal is already aborted before spawn', async () => {
    const controller = new AbortController()
    controller.abort()
    const fake = fakeSpawn({ code: 0 })
    const error = await catchAsync(
      extractAudio('in.mp4', join(tempDir, 'out.mp3'), {
        spawnImpl: fake.spawnImpl,
        signal: controller.signal,
      }),
    )
    expect(error.category).toBe('internal')
    expect(error.retryable).toBe(true)
    expect(error.message).toContain('已取消')
    expect(fake.calls).toHaveLength(0)
  })
})

describe('splitAudio', () => {
  it('splits with the default 540s segment and returns sorted segment paths', async () => {
    const outDir = join(tempDir, 'segments')
    const audioPath = join(tempDir, 'audio.mp3')
    let seenArgs: string[] = []
    const fake = fakeSpawn((_command, args) => {
      seenArgs = args
      return {
        code: 0,
        onStart: async () => {
          // Write out of order to verify sorting; add unrelated files to verify filtering.
          await writeFile(join(outDir, 'segment_001.mp3'), 'b')
          await writeFile(join(outDir, 'segment_000.mp3'), 'a')
          await writeFile(join(outDir, 'notes.txt'), 'ignore')
          await writeFile(join(outDir, 'other.mp3'), 'ignore')
        },
      }
    })
    const files = await splitAudio(audioPath, outDir, undefined, { spawnImpl: fake.spawnImpl })
    expect(files).toEqual([
      join(outDir, 'segment_000.mp3'),
      join(outDir, 'segment_001.mp3'),
    ])
    expect(fake.calls).toEqual([
      {
        command: 'ffmpeg',
        args: [
          '-hide_banner',
          '-loglevel',
          'error',
          '-y',
          '-i',
          audioPath,
          '-f',
          'segment',
          '-segment_time',
          '540',
          '-c',
          'copy',
          join(outDir, 'segment_%03d.mp3'),
        ],
      },
    ])
    expect(seenArgs).toContain('540')
  })

  it('honours a custom segmentSeconds', async () => {
    const outDir = join(tempDir, 'segments-90')
    const fake = fakeSpawn({
      code: 0,
      onStart: async () => {
        await writeFile(join(outDir, 'segment_000.mp3'), 'x')
      },
    })
    await splitAudio(join(tempDir, 'a.mp3'), outDir, 90, { spawnImpl: fake.spawnImpl })
    const timeFlag = fake.calls[0].args.indexOf('-segment_time')
    expect(fake.calls[0].args[timeFlag + 1]).toBe('90')
  })

  it('fails when ffmpeg reports no segments and on invalid segmentSeconds', async () => {
    const outDir = join(tempDir, 'empty-segments')
    const fake = fakeSpawn({ code: 0 })
    const error = await catchAsync(
      splitAudio(join(tempDir, 'a.mp3'), outDir, 540, { spawnImpl: fake.spawnImpl }),
    )
    expect(error.category).toBe('internal')
    expect(error.retryable).toBe(true)
    expect(error.message).toContain('没有找到片段文件')

    const fake2 = fakeSpawn({ code: 0 })
    const invalid = await catchAsync(
      splitAudio(join(tempDir, 'a.mp3'), join(tempDir, 'bad'), 0, { spawnImpl: fake2.spawnImpl }),
    )
    expect(invalid.category).toBe('invalid-request')
    expect(fake2.calls).toHaveLength(0)
  })
})

describe('temp filesystem helpers', () => {
  it('removePath removes files and trees and is tolerant of missing targets', async () => {
    const file = join(tempDir, 'file.txt')
    await writeFile(file, 'hello')
    await expect(removePath(file)).resolves.toEqual({ ok: true })
    expect(await exists(file)).toBe(false)

    const tree = join(tempDir, 'tree')
    await mkdir(join(tree, 'deep'), { recursive: true })
    await writeFile(join(tree, 'deep', 'x.txt'), 'x')
    await expect(removePath(tree)).resolves.toEqual({ ok: true })
    expect(await exists(tree)).toBe(false)

    await expect(removePath(join(tempDir, 'never-existed'))).resolves.toEqual({ ok: true })
  })

  it('ensureWritableDirectory creates nested dirs, writes a probe and cleans it up', async () => {
    const dir = join(tempDir, 'a', 'b', 'c')
    await expect(ensureWritableDirectory(dir)).resolves.toEqual({ ok: true })
    expect(await exists(dir)).toBe(true)
    expect(await readdir(dir)).toEqual([])

    const blocker = join(tempDir, 'blocker')
    await writeFile(blocker, 'not a directory')
    const failed = await ensureWritableDirectory(blocker)
    expect(failed.ok).toBe(false)
    expect(typeof failed.error).toBe('string')
    expect(failed.error?.length).toBeGreaterThan(0)
  })

  it('directoryStats recursively counts files and bytes, and returns zeros on failure', async () => {
    await writeFile(join(tempDir, 'a.txt'), '123')
    await mkdir(join(tempDir, 'sub', 'deep'), { recursive: true })
    await writeFile(join(tempDir, 'sub', 'b.bin'), Buffer.alloc(5, 1))
    await writeFile(join(tempDir, 'sub', 'deep', 'c'), 'xy')

    await expect(directoryStats(tempDir)).resolves.toEqual({ files: 3, bytes: 10 })
    await expect(directoryStats(join(tempDir, 'missing'))).resolves.toEqual({ files: 0, bytes: 0 })
  })

  it('cleanDirectory removes entries but keeps the directory itself', async () => {
    await writeFile(join(tempDir, 'a.txt'), 'a')
    await mkdir(join(tempDir, 'nested', 'deep'), { recursive: true })
    await writeFile(join(tempDir, 'nested', 'deep', 'b.txt'), 'b')

    const result = await cleanDirectory(tempDir)
    expect(result).toEqual({ ok: true, removed: 2 })
    expect(await exists(tempDir)).toBe(true)
    expect(await readdir(tempDir)).toEqual([])

    const missingDir = join(tempDir, 'fresh')
    await expect(cleanDirectory(missingDir)).resolves.toEqual({ ok: true, removed: 0 })
    expect(await exists(missingDir)).toBe(true)
  })
})
