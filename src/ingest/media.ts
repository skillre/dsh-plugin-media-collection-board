/**
 * Temporary media helpers: streamed download, ffmpeg audio extraction/splitting,
 * and small filesystem utilities for the temp-directory lifecycle.
 *
 * Video/audio files are processing material only and live under the plugin's
 * private temp directory. Nothing here keeps a video as a collected artifact.
 */
import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { createWriteStream } from 'node:fs'
import { mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { DOUYIN_MOBILE_USER_AGENT } from './douyin.js'
import {
  IngestError,
  classifyHttpStatus,
  redactSecrets,
  safeTechnical,
  toIngestError,
} from './errors.js'
import { isAbortLike, withTimeout } from './http.js'

// ---------------------------------------------------------------------------
// Process runner
// ---------------------------------------------------------------------------

export interface ProcessResult {
  code: number | null
  signal: NodeJS.Signals | null
  stdout: string
  stderr: string
  timedOut: boolean
  aborted: boolean
  error?: NodeJS.ErrnoException
}

export interface RunProcessOptions {
  spawnImpl?: typeof spawn
  signal?: AbortSignal
  timeoutMs?: number
}

const MAX_CAPTURE_CHARS = 64 * 1024

/**
 * Run a command, capture bounded stdout/stderr and resolve on close, spawn
 * error, timeout or abort. Never rejects; callers classify the result.
 */
export async function runProcess(
  command: string,
  args: readonly string[],
  options: RunProcessOptions = {},
): Promise<ProcessResult> {
  const spawnImpl = options.spawnImpl ?? spawn
  const timeoutMs = options.timeoutMs ?? 10 * 60 * 1000

  return await new Promise<ProcessResult>((resolve) => {
    let settled = false
    let stdout = ''
    let stderr = ''
    let child: ChildProcess | undefined
    let timer: ReturnType<typeof setTimeout> | undefined

    const cleanup = (): void => {
      if (timer !== undefined) {
        clearTimeout(timer)
        timer = undefined
      }
      options.signal?.removeEventListener('abort', onAbort)
    }

    const finish = (result: ProcessResult): void => {
      if (settled) return
      settled = true
      cleanup()
      resolve(result)
    }

    const killChild = (): void => {
      try {
        child?.kill('SIGKILL')
      } catch {
        // process may already be gone or the test double has no kill()
      }
    }

    const onAbort = (): void => {
      killChild()
      finish({
        code: null,
        signal: 'SIGKILL',
        stdout,
        stderr,
        timedOut: false,
        aborted: true,
      })
    }

    if (options.signal?.aborted) {
      finish({ code: null, signal: null, stdout, stderr, timedOut: false, aborted: true })
      return
    }
    options.signal?.addEventListener('abort', onAbort, { once: true })

    try {
      child = spawnImpl(command, [...args], {
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      })
    } catch (error) {
      finish({
        code: null,
        signal: null,
        stdout,
        stderr,
        timedOut: false,
        aborted: false,
        error: error as NodeJS.ErrnoException,
      })
      return
    }

    const append = (bucket: 'stdout' | 'stderr', chunk: unknown): void => {
      const text =
        typeof chunk === 'string'
          ? chunk
          : Buffer.isBuffer(chunk)
            ? chunk.toString('utf8')
            : String(chunk)
      if (bucket === 'stdout') {
        if (stdout.length < MAX_CAPTURE_CHARS) {
          stdout += text.slice(0, MAX_CAPTURE_CHARS - stdout.length)
        }
      } else if (stderr.length < MAX_CAPTURE_CHARS) {
        stderr += text.slice(0, MAX_CAPTURE_CHARS - stderr.length)
      }
    }

    child.stdout?.on('data', (chunk: unknown) => append('stdout', chunk))
    child.stderr?.on('data', (chunk: unknown) => append('stderr', chunk))
    child.on('error', (error: NodeJS.ErrnoException) => {
      finish({
        code: null,
        signal: null,
        stdout,
        stderr,
        timedOut: false,
        aborted: false,
        error,
      })
    })
    child.on('close', (code: number | null, signal: NodeJS.Signals | null) => {
      finish({ code, signal, stdout, stderr, timedOut: false, aborted: false })
    })

    timer = setTimeout(
      () => {
        timer = undefined
        killChild()
        finish({
          code: null,
          signal: 'SIGKILL',
          stdout,
          stderr,
          timedOut: true,
          aborted: false,
        })
      },
      Math.max(1, timeoutMs),
    )
    // Do not keep the event loop alive solely for this timer.
    ;(timer as unknown as { unref?: () => void }).unref?.()
  })
}

// ---------------------------------------------------------------------------
// ffmpeg capability + audio processing
// ---------------------------------------------------------------------------

export interface FfmpegProbe {
  available: boolean
  version?: string
  message?: string
  /** Why an unavailable probe failed: no binary on PATH vs. found but not runnable. */
  reason?: 'missing' | 'broken'
  /** One-line diagnostic from a found-but-broken ffmpeg (for example a dyld error). */
  technical?: string
}

function firstDiagnosticLine(stdout: string, stderr: string): string | undefined {
  const line = `${stderr}\n${stdout}`
    .split(/\r?\n/)
    .map((part) => part.trim())
    .find((part) => part.length > 0)
  if (line === undefined) return undefined
  const clipped = line.length > 300 ? `${line.slice(0, 300)}…` : line
  return safeTechnical(clipped)
}

/** Probe `ffmpeg -version`; never throws and never installs anything. */
export async function checkFfmpeg(
  options: { spawnImpl?: typeof spawn; timeoutMs?: number } = {},
): Promise<FfmpegProbe> {
  try {
    const result = await runProcess('ffmpeg', ['-version'], {
      spawnImpl: options.spawnImpl,
      timeoutMs: options.timeoutMs ?? 4000,
    })
    if (result.error !== undefined) {
      if (result.error.code === 'ENOENT') {
        return {
          available: false,
          message: '未检测到 ffmpeg，请先安装 ffmpeg 并确保它位于 PATH 中。',
          reason: 'missing',
        }
      }
      const technical = safeTechnical(result.error)
      return {
        available: false,
        message: '检测到 ffmpeg，但它无法启动（安装可能不完整）。',
        reason: 'broken',
        ...(technical !== undefined ? { technical } : {}),
      }
    }
    if (result.timedOut) {
      return { available: false, message: '检测 ffmpeg 超时，请稍后重试。' }
    }
    if (result.aborted) {
      return { available: false, message: 'ffmpeg 检测已取消。' }
    }
    if (result.code !== 0) {
      const technical = firstDiagnosticLine(result.stdout, result.stderr)
      return {
        available: false,
        message: '检测到 ffmpeg，但它无法正常运行（安装可能不完整或依赖缺失）。',
        reason: 'broken',
        ...(technical !== undefined ? { technical } : {}),
      }
    }
    const firstLine = `${result.stdout}\n${result.stderr}`
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line.length > 0)
    const probe: FfmpegProbe = { available: true }
    if (firstLine !== undefined) probe.version = firstLine.slice(0, 200)
    return probe
  } catch {
    return { available: false, message: '检测 ffmpeg 时发生错误，请稍后重试。' }
  }
}

export interface ProcessOptions {
  spawnImpl?: typeof spawn
  signal?: AbortSignal
  timeoutMs?: number
}

const DEFAULT_PROCESS_TIMEOUT_MS = 10 * 60 * 1000

function ffmpegTechnical(result: ProcessResult): string | undefined {
  const raw = result.stderr.trim() || result.stdout.trim()
  if (raw.length === 0) return undefined
  const tail = raw.length > 500 ? raw.slice(-500) : raw
  const redacted = redactSecrets(tail)
  return redacted.length > 500 ? redacted.slice(-500) : redacted
}

function missingFfmpegError(): IngestError {
  return new IngestError('转写需要 FFmpeg，本机暂未检测到 FFmpeg。', {
    category: 'dependency-missing',
    retryable: false,
    hint: '请先安装 FFmpeg，并确认 ffmpeg 命令位于 PATH 中，然后重试转写。',
    nextAction: 'settings-environment',
    technical: 'spawn ffmpeg: ENOENT',
  })
}

function processFailure(result: ProcessResult, action: string): IngestError {
  if (result.error?.code === 'ENOENT') return missingFfmpegError()
  if (result.aborted) {
    return new IngestError(`${action}已取消，请稍后重试。`, {
      category: 'internal',
      retryable: true,
      hint: '可以稍后重试转写。',
      nextAction: 'retry',
    })
  }
  if (result.timedOut) {
    return new IngestError(`${action}超时，请稍后重试。`, {
      category: 'internal',
      retryable: true,
      hint: '请稍后重试转写；如果视频较长，可以稍等片刻再试。',
      nextAction: 'retry',
      technical: 'ffmpeg timed out',
    })
  }
  const technical =
    result.error !== undefined
      ? safeTechnical(result.error)
      : (ffmpegTechnical(result) ?? `ffmpeg exited with code ${result.code ?? 'null'}`)
  return new IngestError(`${action}失败，请稍后重试。`, {
    category: 'internal',
    retryable: true,
    hint: '请稍后重试转写；如果反复失败，请检查 FFmpeg 是否工作正常。',
    nextAction: 'retry',
    technical,
  })
}

async function ensureDirOrThrow(dir: string): Promise<void> {
  try {
    await mkdir(dir, { recursive: true })
  } catch (error) {
    throw new IngestError('无法创建临时媒体目录，请检查插件数据目录的权限与磁盘空间。', {
      category: 'internal',
      retryable: true,
      hint: '请到「设置 → 数据与维护」检查临时目录是否可写，然后重试。',
      nextAction: 'settings-environment',
      technical: safeTechnical(error),
      cause: error,
    })
  }
}

/** Extract a mono/stereo mp3 track from a downloaded video with ffmpeg. */
export async function extractAudio(
  videoPath: string,
  audioPath: string,
  options: ProcessOptions = {},
): Promise<{ path: string }> {
  await ensureDirOrThrow(dirname(audioPath))
  const args = [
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
  ]
  const result = await runProcess('ffmpeg', args, {
    spawnImpl: options.spawnImpl,
    signal: options.signal,
    timeoutMs: options.timeoutMs ?? DEFAULT_PROCESS_TIMEOUT_MS,
  })
  if (result.error !== undefined || result.timedOut || result.aborted || result.code !== 0) {
    throw processFailure(result, '从视频提取音频')
  }
  return { path: audioPath }
}

/** Split an audio file into mp3 segments (default 540s each) by stream copy. */
export async function splitAudio(
  audioPath: string,
  outDir: string,
  segmentSeconds: number = 540,
  options: ProcessOptions = {},
): Promise<string[]> {
  if (!Number.isFinite(segmentSeconds) || segmentSeconds <= 0) {
    throw new IngestError('音频分段时长必须是正数。', {
      category: 'invalid-request',
      retryable: false,
    })
  }
  await ensureDirOrThrow(outDir)
  const pattern = join(outDir, 'segment_%03d.mp3')
  const args = [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-i',
    audioPath,
    '-f',
    'segment',
    '-segment_time',
    String(segmentSeconds),
    '-c',
    'copy',
    pattern,
  ]
  const result = await runProcess('ffmpeg', args, {
    spawnImpl: options.spawnImpl,
    signal: options.signal,
    timeoutMs: options.timeoutMs ?? DEFAULT_PROCESS_TIMEOUT_MS,
  })
  if (result.error !== undefined || result.timedOut || result.aborted || result.code !== 0) {
    throw processFailure(result, '切分音频')
  }
  let names: string[]
  try {
    names = (await readdir(outDir))
      .filter((name) => name.startsWith('segment_') && name.endsWith('.mp3'))
      .sort()
  } catch (error) {
    throw new IngestError('读取音频分段文件失败，请稍后重试。', {
      category: 'internal',
      retryable: true,
      hint: '请稍后重试转写。',
      nextAction: 'retry',
      technical: safeTechnical(error),
    })
  }
  if (names.length === 0) {
    throw new IngestError('音频切分完成，但没有找到片段文件，请稍后重试。', {
      category: 'internal',
      retryable: true,
      hint: '请稍后重试转写。',
      nextAction: 'retry',
    })
  }
  return names.map((name) => join(outDir, name))
}

// ---------------------------------------------------------------------------
// Tencent Cloud ASR audio preparation
// ---------------------------------------------------------------------------

/** Inline audio upload limit for Tencent `CreateRecTask` (`SourceType=1`). */
export const TENCENT_AUDIO_HARD_LIMIT_BYTES = 5 * 1024 * 1024
/** Keep a safety margin below the 5 MB inline upload hard limit. */
export const TENCENT_AUDIO_SAFE_BYTES = Math.floor(4.8 * 1024 * 1024)
export const TENCENT_AUDIO_SEGMENT_SECONDS = 300

export interface TencentAudioOptions extends ProcessOptions {
  /** Target segment length in seconds (default 300). */
  segmentSeconds?: number
}

/**
 * Prepare audio for Tencent Cloud recording-file recognition:
 * re-encode to mono 16 kHz / 48 kbps mp3, then split into ~300 s chunks that
 * stay far below the 5 MB inline base64 upload limit. If any chunk somehow
 * exceeds the safe size, re-split with shorter chunks.
 */
export async function prepareTencentAudio(
  audioPath: string,
  outDir: string,
  options: TencentAudioOptions = {},
): Promise<string[]> {
  await ensureDirOrThrow(outDir)
  const encodedPath = join(outDir, 'audio-16k.mp3')
  const encodeArgs = [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-i',
    audioPath,
    '-vn',
    '-ac',
    '1',
    '-ar',
    '16000',
    '-c:a',
    'libmp3lame',
    '-b:a',
    '48k',
    encodedPath,
  ]
  const encoded = await runProcess('ffmpeg', encodeArgs, {
    ...(options.spawnImpl !== undefined ? { spawnImpl: options.spawnImpl } : {}),
    ...(options.signal !== undefined ? { signal: options.signal } : {}),
    timeoutMs: options.timeoutMs ?? DEFAULT_PROCESS_TIMEOUT_MS,
  })
  if (encoded.error !== undefined || encoded.timedOut || encoded.aborted || encoded.code !== 0) {
    throw processFailure(encoded, '为腾讯云转码音频')
  }

  const attempts: number[] = []
  const initial =
    typeof options.segmentSeconds === 'number' && Number.isFinite(options.segmentSeconds) && options.segmentSeconds > 0
      ? Math.floor(options.segmentSeconds)
      : TENCENT_AUDIO_SEGMENT_SECONDS
  attempts.push(initial)
  if (initial >= 300) attempts.push(180)
  if (initial >= 180) attempts.push(120)
  attempts.push(60)

  let lastTooLarge: number | undefined
  for (const seconds of attempts) {
    // Remove any prior attempt's segments before re-splitting.
    let existing: string[] = []
    try {
      existing = await readdir(outDir)
    } catch {
      existing = []
    }
    for (const name of existing) {
      if (name.startsWith('tencent_') && name.endsWith('.mp3')) {
        await rm(join(outDir, name), { force: true })
      }
    }
    const pattern = join(outDir, 'tencent_%03d.mp3')
    const splitArgs = [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-i',
      encodedPath,
      '-f',
      'segment',
      '-segment_time',
      String(seconds),
      '-reset_timestamps',
      '1',
      '-c',
      'copy',
      pattern,
    ]
    const split = await runProcess('ffmpeg', splitArgs, {
      ...(options.spawnImpl !== undefined ? { spawnImpl: options.spawnImpl } : {}),
      ...(options.signal !== undefined ? { signal: options.signal } : {}),
      timeoutMs: options.timeoutMs ?? DEFAULT_PROCESS_TIMEOUT_MS,
    })
    if (split.error !== undefined || split.timedOut || split.aborted || split.code !== 0) {
      throw processFailure(split, '切分腾讯云音频')
    }
    let names: string[]
    try {
      names = (await readdir(outDir))
        .filter((name) => name.startsWith('tencent_') && name.endsWith('.mp3'))
        .sort()
    } catch (error) {
      throw new IngestError('读取腾讯云音频分段失败，请稍后重试。', {
        category: 'internal',
        retryable: true,
        hint: '请稍后重试转写。',
        nextAction: 'retry',
        technical: safeTechnical(error),
      })
    }
    if (names.length === 0) {
      throw new IngestError('腾讯云音频切分完成，但没有找到片段文件，请稍后重试。', {
        category: 'internal',
        retryable: true,
        hint: '请稍后重试转写。',
        nextAction: 'retry',
      })
    }
    let tooLarge: number | undefined
    for (const name of names) {
      const info = await stat(join(outDir, name))
      if (info.size >= TENCENT_AUDIO_SAFE_BYTES) {
        tooLarge = info.size
        break
      }
    }
    if (tooLarge === undefined) {
      return names.map((name) => join(outDir, name))
    }
    lastTooLarge = tooLarge
  }
  throw new IngestError('腾讯云音频分段仍然超过 5MB 上限，文字稿尚未生成。', {
    category: 'invalid-request',
    retryable: false,
    hint: '该音频码率异常，请重试导入；若反复出现请反馈问题。',
    nextAction: 'retry',
    technical: lastTooLarge !== undefined ? `largest segment ${lastTooLarge} bytes` : undefined,
  })
}

// ---------------------------------------------------------------------------
// Download
// ---------------------------------------------------------------------------

export interface DownloadOptions {
  fetchImpl?: typeof fetch
  signal?: AbortSignal
  timeoutMs?: number
  maxBytes?: number
}

export const DEFAULT_DOWNLOAD_MAX_BYTES = 500 * 1024 * 1024
export const DEFAULT_DOWNLOAD_TIMEOUT_MS = 5 * 60 * 1000

class ByteLimitError extends Error {
  constructor() {
    super('media exceeds maxBytes')
    this.name = 'ByteLimitError'
  }
}

class ByteLimitTransform extends Transform {
  bytes = 0
  private readonly maxBytes: number

  constructor(maxBytes: number) {
    super()
    this.maxBytes = maxBytes
  }

  override _transform(
    chunk: Buffer | Uint8Array,
    _encoding: BufferEncoding,
    callback: (error?: Error | null, data?: Buffer | Uint8Array) => void,
  ): void {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    this.bytes += buffer.length
    if (this.bytes > this.maxBytes) {
      callback(new ByteLimitError())
      return
    }
    callback(null, buffer)
  }
}

function tooLargeError(maxBytes: number): IngestError {
  return new IngestError('视频文件过大，已超过临时下载上限，无法继续转写。', {
    category: 'provider-unavailable',
    retryable: false,
    hint: '这条视频超出了当前可处理的临时媒体大小，文字稿暂时无法生成；收藏和笔记不受影响。',
    nextAction: 'none',
    technical: `maxBytes=${maxBytes}`,
  })
}

function errorCodeOf(error: unknown): string | undefined {
  if (error === null || typeof error !== 'object') return undefined
  const record = error as { code?: unknown; cause?: { code?: unknown } }
  if (typeof record.code === 'string') return record.code
  if (record.cause !== null && typeof record.cause === 'object' && typeof record.cause.code === 'string') {
    return record.cause.code
  }
  return undefined
}

const DISK_ERROR_CODES = new Set([
  'ENOSPC',
  'EACCES',
  'EPERM',
  'EROFS',
  'EDQUOT',
  'EMFILE',
  'ENFILE',
  'EIO',
  'ENOTDIR',
  'EISDIR',
])

function diskWriteError(error: unknown): IngestError {
  return new IngestError('保存临时视频文件失败，请检查临时目录的权限与磁盘空间。', {
    category: 'internal',
    retryable: true,
    hint: '请到「设置 → 数据与维护」检查临时目录是否可写、磁盘是否已满，然后重试。',
    nextAction: 'settings-environment',
    technical: safeTechnical(error),
    cause: error,
  })
}

function downloadHttpError(status: number): IngestError {
  const classified = classifyHttpStatus(status, { service: '抖音视频下载', feature: 'collection' })
  return new IngestError(classified.message, {
    category: classified.category,
    retryable: classified.retryable,
    hint: classified.hint,
    nextAction: classified.nextAction,
    technical: `HTTP ${status}`,
    status,
  })
}

/**
 * Stream a media URL to `destPath` with a hard byte cap and partial-file cleanup.
 * Returns the number of bytes actually written.
 */
export async function downloadMedia(
  url: string,
  destPath: string,
  options: DownloadOptions = {},
): Promise<{ path: string; bytes: number }> {
  const fetchImpl = options.fetchImpl ?? fetch
  const maxBytes = options.maxBytes ?? DEFAULT_DOWNLOAD_MAX_BYTES
  const timeoutMs = options.timeoutMs ?? DEFAULT_DOWNLOAD_TIMEOUT_MS
  const signal = withTimeout(options.signal, timeoutMs)

  try {
    try {
      await mkdir(dirname(destPath), { recursive: true })
    } catch (error) {
      throw diskWriteError(error)
    }

    let response: Response
    try {
      response = await fetchImpl(url, {
        method: 'GET',
        redirect: 'follow',
        headers: {
          'User-Agent': DOUYIN_MOBILE_USER_AGENT,
          Accept: '*/*',
          'Accept-Language': 'zh-CN,zh;q=0.9',
          Referer: 'https://www.douyin.com/',
        },
        signal,
      })
    } catch (error) {
      if (error instanceof IngestError) throw error
      throw toIngestError(error, {
        category: 'network',
        message: '视频下载失败，请检查网络连接后重试。',
        retryable: true,
        nextAction: 'retry',
      })
    }

    if (!response.ok) throw downloadHttpError(response.status)

    const declaredLength = response.headers?.get?.('content-length')
    if (declaredLength != null && declaredLength !== '') {
      const parsedLength = Number(declaredLength)
      if (Number.isFinite(parsedLength) && parsedLength > maxBytes) {
        try {
          await response.body?.cancel()
        } catch {
          // ignore
        }
        throw tooLargeError(maxBytes)
      }
    }

    const body = response.body
    if (body === null || body === undefined) {
      let bytes: Uint8Array
      try {
        bytes = new Uint8Array(await response.arrayBuffer())
      } catch (error) {
        if (isAbortLike(error)) {
          throw toIngestError(error, {
            category: 'network',
            message: '请求超时或被取消',
            retryable: true,
            nextAction: 'retry',
          })
        }
        throw toIngestError(error, {
          category: 'network',
          message: '视频下载中断，请检查网络连接后重试。',
          retryable: true,
          nextAction: 'retry',
        })
      }
      if (bytes.byteLength > maxBytes) throw tooLargeError(maxBytes)
      try {
        await writeFile(destPath, bytes)
      } catch (error) {
        throw diskWriteError(error)
      }
      return { path: destPath, bytes: bytes.byteLength }
    }

    const limiter = new ByteLimitTransform(maxBytes)
    try {
      const hasReader = typeof (body as unknown as { getReader?: unknown }).getReader === 'function'
      const source = hasReader
        ? Readable.fromWeb(
            body as unknown as import('node:stream/web').ReadableStream<Uint8Array>,
          )
        : Readable.from(body as unknown as AsyncIterable<Uint8Array>)
      await pipeline(source, limiter, createWriteStream(destPath))
    } catch (error) {
      if (error instanceof ByteLimitError) throw tooLargeError(maxBytes)
      if (DISK_ERROR_CODES.has(errorCodeOf(error) ?? '')) throw diskWriteError(error)
      throw toIngestError(error, {
        category: 'network',
        message: '视频下载中断，请检查网络连接后重试。',
        retryable: true,
        nextAction: 'retry',
      })
    }
    return { path: destPath, bytes: limiter.bytes }
  } catch (error) {
    try {
      await rm(destPath, { force: true })
    } catch {
      // best-effort partial cleanup; the caller reports the original failure
    }
    if (error instanceof IngestError) throw error
    throw toIngestError(error, {
      category: 'internal',
      message: '保存临时视频文件失败，请稍后重试。',
      retryable: true,
      nextAction: 'retry',
    })
  }
}

// ---------------------------------------------------------------------------
// Filesystem helpers for the temp-media lifecycle
// ---------------------------------------------------------------------------

function shortError(error: unknown): string {
  const raw = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
  const redacted = redactSecrets(raw).trim()
  const text = redacted.length > 0 ? redacted : '未知错误'
  return text.length > 300 ? `${text.slice(0, 300)}…` : text
}

/** Remove a file or directory tree; never throws. */
export async function removePath(target: string): Promise<{ ok: boolean; error?: string }> {
  try {
    await rm(target, { recursive: true, force: true })
    return { ok: true }
  } catch (error) {
    return { ok: false, error: shortError(error) }
  }
}

/** mkdir -p then verify by writing and removing a probe file; never throws. */
export async function ensureWritableDirectory(dir: string): Promise<{ ok: boolean; error?: string }> {
  const probe = join(
    dir,
    `.mcw-write-probe-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
  )
  try {
    await mkdir(dir, { recursive: true })
    await writeFile(probe, 'ok', { encoding: 'utf8' })
    await rm(probe, { force: true })
    return { ok: true }
  } catch (error) {
    try {
      await rm(probe, { force: true })
    } catch {
      // ignore probe cleanup failure
    }
    return { ok: false, error: shortError(error) }
  }
}

/** Recursively count regular files and their total bytes; returns zeros on failure. */
export async function directoryStats(dir: string): Promise<{ files: number; bytes: number }> {
  let files = 0
  let bytes = 0
  const stack: string[] = [dir]
  while (stack.length > 0) {
    const current = stack.pop() as string
    let entries
    try {
      entries = await readdir(current, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      const target = join(current, entry.name)
      if (entry.isDirectory()) {
        stack.push(target)
      } else if (entry.isFile()) {
        files += 1
        try {
          const stats = await stat(target)
          bytes += stats.size
        } catch {
          // file vanished between readdir and stat; keep what we counted
        }
      }
    }
  }
  return { files, bytes }
}

/**
 * Remove every entry inside `dir` (keeping the directory itself) for startup
 * or manual cleanup. Continues past individual failures and reports how many
 * top-level entries were removed plus the first error, if any.
 */
export async function cleanDirectory(
  dir: string,
): Promise<{ ok: boolean; removed: number; error?: string }> {
  let entries: string[]
  try {
    await mkdir(dir, { recursive: true })
    entries = await readdir(dir)
  } catch (error) {
    return { ok: false, removed: 0, error: shortError(error) }
  }
  let removed = 0
  let firstError: string | undefined
  for (const name of entries) {
    try {
      await rm(join(dir, name), { recursive: true, force: true })
      removed += 1
    } catch (error) {
      if (firstError === undefined) firstError = shortError(error)
    }
  }
  if (firstError !== undefined) return { ok: false, removed, error: firstError }
  return { ok: true, removed }
}
