import type { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  TENCENT_AUDIO_SEGMENT_SECONDS,
  prepareTencentAudio,
} from '../src/ingest/media.js'

type SpawnFn = typeof spawn

interface Call {
  command: string
  args: string[]
}

/**
 * Minimal ffmpeg fake: the encode step writes a small placeholder file; each
 * split step writes whatever files the supplied hook asks for.
 */
function fakeSpawn(
  onSplit: (callIndex: number, outDir: string, pattern: string) => Promise<void> | void,
): { spawnImpl: SpawnFn; calls: Call[] } {
  const calls: Call[] = []
  const spawnImpl = ((command: string, args: readonly string[]) => {
    const copy = [...args]
    calls.push({ command, args: copy })
    const emitter = new EventEmitter() as EventEmitter & {
      stdout: EventEmitter
      stderr: EventEmitter
      kill: () => boolean
    }
    emitter.stdout = new EventEmitter()
    emitter.stderr = new EventEmitter()
    emitter.kill = () => true
    queueMicrotask(() => {
      void (async () => {
        try {
          const segmentIndex = copy.indexOf('-segment_time')
          const isSplit = segmentIndex >= 0
          if (isSplit) {
            const pattern = copy[copy.length - 1] ?? ''
            const outDir = dirname(pattern)
            await onSplit(calls.filter((call) => call.args.includes('-segment_time')).length - 1, outDir, pattern)
          } else {
            const output = copy[copy.length - 1]!
            await writeFile(output, 'fake-encoded-audio')
          }
          emitter.emit('close', 0, null)
        } catch (error) {
          emitter.emit('error', error)
        }
      })()
    })
    return emitter as unknown as ChildProcess
  }) as unknown as SpawnFn
  return { spawnImpl, calls }
}

let tempDir: string
beforeEach(async () => {
  tempDir = await mkdtemp(join(tmpdir(), 'mcb-tencent-media-'))
})
afterEach(async () => {
  await rm(tempDir, { recursive: true, force: true })
})

describe('prepareTencentAudio', () => {
  it('re-encodes to mono 16 kHz 48 kbps mp3 and splits at 300 seconds', async () => {
    const audioPath = join(tempDir, 'input.mp3')
    await writeFile(audioPath, 'raw-audio')
    const outDir = join(tempDir, 'tencent')
    const { spawnImpl, calls } = fakeSpawn(async (_index, dir, pattern) => {
      const file = pattern.replace('%03d', '000')
      await writeFile(file, 'segment-bytes')
      expect(dir).toBe(outDir)
    })
    const segments = await prepareTencentAudio(audioPath, outDir, { spawnImpl })
    expect(segments).toEqual([join(outDir, 'tencent_000.mp3')])
    expect(calls).toHaveLength(2)
    const encode = calls[0]!
    expect(encode.command).toBe('ffmpeg')
    expect(encode.args).toContain('libmp3lame')
    expect(encode.args.slice(encode.args.indexOf('-ac'), encode.args.indexOf('-ac') + 2)).toEqual(['-ac', '1'])
    expect(encode.args.slice(encode.args.indexOf('-ar'), encode.args.indexOf('-ar') + 2)).toEqual(['-ar', '16000'])
    expect(encode.args.slice(encode.args.indexOf('-b:a'), encode.args.indexOf('-b:a') + 2)).toEqual(['-b:a', '48k'])
    expect(encode.args[encode.args.length - 1]).toBe(join(outDir, 'audio-16k.mp3'))

    const split = calls[1]!
    expect(split.args[split.args.indexOf('-segment_time') + 1]).toBe(String(TENCENT_AUDIO_SEGMENT_SECONDS))
    expect(split.args.slice(split.args.indexOf('-reset_timestamps'), split.args.indexOf('-reset_timestamps') + 2)).toEqual([
      '-reset_timestamps',
      '1',
    ])
    expect(split.args[split.args.length - 1]).toBe(join(outDir, 'tencent_%03d.mp3'))
    expect((await stat(segments[0]!)).size).toBeLessThan(4.8 * 1024 * 1024)
  })

  it('re-splits with shorter chunks when a segment exceeds the safe size', async () => {
    const audioPath = join(tempDir, 'input.mp3')
    await writeFile(audioPath, 'raw-audio')
    const outDir = join(tempDir, 'tencent')
    const { spawnImpl, calls } = fakeSpawn(async (splitIndex, _dir, pattern) => {
      const file = pattern.replace('%03d', '000')
      if (splitIndex === 0) {
        await writeFile(file, Buffer.alloc(Math.floor(4.8 * 1024 * 1024) + 1, 1))
      } else {
        await writeFile(file, 'small-segment')
      }
    })
    const segments = await prepareTencentAudio(audioPath, outDir, { spawnImpl })
    expect(segments).toEqual([join(outDir, 'tencent_000.mp3')])
    const splitCalls = calls.filter((call) => call.args.includes('-segment_time'))
    expect(splitCalls).toHaveLength(2)
    expect(splitCalls[0]!.args[splitCalls[0]!.args.indexOf('-segment_time') + 1]).toBe('300')
    expect(splitCalls[1]!.args[splitCalls[1]!.args.indexOf('-segment_time') + 1]).toBe('180')
    expect(await readFile(segments[0]!, 'utf8')).toBe('small-segment')
  })
})
