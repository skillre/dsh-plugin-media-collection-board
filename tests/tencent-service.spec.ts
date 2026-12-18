import { describe, expect, it } from 'vitest'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { IngestError } from '../src/ingest/errors.js'
import { LibraryStore, emptyLibrary, normalizeLoaded } from '../src/store.js'
import { ServiceError } from '../src/service.js'
import type { TranscriptionProviderConfig } from '../src/types.js'
import { SILICONFLOW, defaultVideoInfo, importOne, makeTestEnv, waitFor } from './helpers.js'

const TENCENT_REF = 'MEDIA_COLLECTION_BOARD_TENCENT_ASR'
const TENCENT_CREDENTIAL = JSON.stringify({ secretId: 'AKIDtest', secretKey: 'secret-value' })

function tencentConfig(overrides: Partial<TranscriptionProviderConfig> = {}): TranscriptionProviderConfig {
  return {
    id: 'tencent-cloud-asr',
    kind: 'tencent-asr',
    label: '腾讯云录音文件识别',
    enabled: true,
    baseUrl: 'https://asr.tencentcloudapi.com',
    model: '16k_zh',
    credentialRef: TENCENT_REF,
    timeoutMs: 60_000,
    ...overrides,
  }
}

interface CapturedTranscribeCall {
  providerKind: string
  providerId: string
  label: string
  hotwords?: Array<{ term: string; weight: number }>
}

describe('Tencent Cloud transcription service integration', () => {
  it('uses Tencent first with automatic hotwords and persists a read-only snapshot and vocabulary learning', async () => {
    const calls: CapturedTranscribeCall[] = []
    const e = await makeTestEnv({
      runtime: {
        resolveVideo: async () =>
          defaultVideoInfo({
            title: 'DeepSeek 与 RAG 实战 #AI #大模型',
            authorName: '硅基流动',
          }),
        resolveCredential: async (ref) =>
          ref === TENCENT_REF ? TENCENT_CREDENTIAL : ref === SILICONFLOW.credentialRef ? 'test-key' : undefined,
        transcribeAudio: async (req) => {
          calls.push({
            providerKind: req.provider.kind,
            providerId: req.provider.id,
            label: req.provider.label,
            ...(req.hotwords !== undefined ? { hotwords: req.hotwords } : {}),
          })
          return {
            text: 'DeepSeek 和 RAG 很好用，值得一试。',
            providerId: req.provider.id,
            providerLabel: req.provider.label,
            model: req.provider.model,
            audioSeconds: 42.5,
          }
        },
      },
    })
    try {
      const { entryId } = await importOne(e)
      await waitFor(e)
      const entry = e.store.snapshot().entries.find((item) => item.id === entryId)!
      expect(entry.status.transcript).toBe('ready')
      const transcript = entry.transcript!
      expect(transcript.state).toBe('ready')
      expect(transcript.providerKind).toBe('tencent-asr')
      expect(transcript.providerId).toBe('tencent-cloud-asr')
      expect(transcript.providerLabel).toBe('腾讯云录音文件识别')
      expect(transcript.model).toBe('16k_zh')
      expect(transcript.audioSeconds).toBe(42.5)
      expect(transcript.hotwordPlan).toBeDefined()
      const snapshot = transcript.hotwordPlan!
      expect(snapshot.engine).toBe('16k_zh')
      expect(snapshot.count).toBe(snapshot.terms.length)
      expect(snapshot.count).toBeGreaterThan(0)
      expect(snapshot.generatedBy).toBe('rules')
      const terms = snapshot.terms.map((item) => item.term)
      expect(terms).toEqual(expect.arrayContaining(['DeepSeek', 'RAG', 'AI', '大模型']))
      expect(snapshot.terms.every((item) => item.weight >= 2 && item.weight <= 11)).toBe(true)
      expect(snapshot.terms.some((item) => item.weight === 100)).toBe(false)
      expect(snapshot.terms.filter((item) => item.weight === 11).length).toBeLessThanOrEqual(3)

      // Only Tencent was called and it received exactly the snapshot plan.
      expect(calls).toHaveLength(1)
      expect(calls[0]!.providerKind).toBe('tencent-asr')
      expect(calls[0]!.hotwords).toEqual(snapshot.terms.map((item) => ({ term: item.term, weight: item.weight })))

      // Vocabulary learned from trusted metadata and counted outcomes.
      const vocab = e.store.snapshot().asrVocabulary
      const deep = vocab.find((item) => item.normalized === 'deepseek')!
      expect(deep.term).toBe('DeepSeek')
      expect(deep.injected).toBe(1)
      expect(deep.hits).toBe(1)
      const rag = vocab.find((item) => item.normalized === 'rag')!
      expect(rag.hits).toBe(1)
      const persisted = JSON.parse(await readFile(join(e.dataDir, 'catalogs', 'asr-vocabulary.json'), 'utf8')) as {
        terms: unknown[]
      }
      expect(persisted.terms.length).toBe(vocab.length)
    } finally {
      await e.cleanup()
    }
  })

  it('uses LLM topic expansion when available and degrades to rules when the model returns nothing useful', async () => {
    const calls: CapturedTranscribeCall[] = []
    const e = await makeTestEnv({
      runtime: {
        resolveVideo: async () => defaultVideoInfo({ title: '聊聊检索增强生成', authorName: '测试博主' }),
        resolveCredential: async (ref) => (ref === TENCENT_REF ? TENCENT_CREDENTIAL : undefined),
        llm: {
          async *stream(requestOptions) {
            const system = typeof requestOptions.system === 'string' ? requestOptions.system : ''
            if (system.includes('热词候选')) {
              yield { type: 'text-delta', index: 0, text: JSON.stringify([{ term: 'RAG', confidence: 0.9 }]) }
              yield { type: 'finish', reason: { kind: 'stop' } }
              return
            }
            throw new Error('other LLM jobs are not part of this test')
          },
        },
        transcribeAudio: async (req) => {
          calls.push({ providerKind: req.provider.kind, providerId: req.provider.id, label: req.provider.label })
          return {
            text: '这期讲 RAG。',
            providerId: req.provider.id,
            providerLabel: req.provider.label,
            model: req.provider.model,
            audioSeconds: 10,
          }
        },
      },
    })
    try {
      const { entryId } = await importOne(e)
      await waitFor(e)
      const transcript = e.store.snapshot().entries.find((item) => item.id === entryId)!.transcript!
      expect(transcript.hotwordPlan?.generatedBy).toBe('rules+llm')
      const rag = transcript.hotwordPlan?.terms.find((item) => item.term === 'RAG')
      expect(rag).toBeDefined()
      expect(rag!.source).toBe('llm')
      expect(rag!.weight).toBeLessThanOrEqual(7)
      expect(calls).toHaveLength(1)
    } finally {
      await e.cleanup()
    }
  })

  it('falls back to SiliconFlow on a Tencent failure and stores no Tencent hotword snapshot on the backup transcript', async () => {
    const calls: CapturedTranscribeCall[] = []
    const e = await makeTestEnv({
      runtime: {
        resolveVideo: async () => defaultVideoInfo({ title: 'DeepSeek 与 RAG 实战 #AI', authorName: '硅基流动' }),
        resolveCredential: async (ref) =>
          ref === TENCENT_REF ? TENCENT_CREDENTIAL : ref === SILICONFLOW.credentialRef ? 'test-key' : undefined,
        transcribeAudio: async (req) => {
          calls.push({
            providerKind: req.provider.kind,
            providerId: req.provider.id,
            label: req.provider.label,
            ...(req.hotwords !== undefined ? { hotwords: req.hotwords } : {}),
          })
          if (req.provider.kind === 'tencent-asr') {
            throw new IngestError('腾讯云本月免费额度可能已用完。', {
              category: 'provider-unavailable',
              retryable: false,
              hint: '会自动尝试备用转写服务。',
              nextAction: 'retry',
            })
          }
          return {
            text: '备用转写结果。',
            providerId: req.provider.id,
            providerLabel: req.provider.label,
            model: req.provider.model,
          }
        },
      },
    })
    try {
      const { entryId } = await importOne(e)
      await waitFor(e)
      const entry = e.store.snapshot().entries.find((item) => item.id === entryId)!
      expect(entry.status.transcript).toBe('ready')
      expect(entry.transcript?.providerKind).toBe('siliconflow')
      expect(entry.transcript?.providerLabel).toBe('硅基流动 SenseVoice')
      expect(entry.transcript?.text).toBe('备用转写结果。')
      expect(entry.transcript?.hotwordPlan).toBeUndefined()
      // Each enabled provider is attempted, in priority order. Tencent tried once
      // (no automatic resubmit); backup succeeded.
      expect(calls.map((call) => call.providerKind)).toEqual(['tencent-asr', 'siliconflow'])
      expect(calls[0]!.hotwords?.length).toBeGreaterThan(0)
      expect(calls[1]!.hotwords).toBeUndefined()
    } finally {
      await e.cleanup()
    }
  })

  it('skips Tencent once the local monthly estimate reaches the 10 hour free allowance and uses the backup', async () => {
    const calls: CapturedTranscribeCall[] = []
    const e = await makeTestEnv({
      runtime: {
        resolveVideo: async (url) =>
          defaultVideoInfo({
            videoId: url.match(/video\/(\d+)/)?.[1] ?? '7000000000000000001',
            title: 'DeepSeek 与 RAG 实战',
            authorName: '硅基流动',
          }),
        resolveCredential: async (ref) =>
          ref === TENCENT_REF ? TENCENT_CREDENTIAL : ref === SILICONFLOW.credentialRef ? 'test-key' : undefined,
        transcribeAudio: async (req) => {
          calls.push({ providerKind: req.provider.kind, providerId: req.provider.id, label: req.provider.label })
          return {
            text: `${req.provider.kind} 结果`,
            providerId: req.provider.id,
            providerLabel: req.provider.label,
            model: req.provider.model,
            ...(req.provider.kind === 'tencent-asr' ? { audioSeconds: 36000 } : {}),
          }
        },
      },
    })
    try {
      const first = await importOne(e, 'https://www.douyin.com/video/7000000000000000001')
      await waitFor(e)
      expect(calls.map((call) => call.providerKind)).toEqual(['tencent-asr'])
      expect(e.store.snapshot().entries.find((item) => item.id === first.entryId)?.transcript?.audioSeconds).toBe(36000)

      calls.length = 0
      const second = await importOne(e, 'https://www.douyin.com/video/7000000000000000002')
      await waitFor(e)
      const entry = e.store.snapshot().entries.find((item) => item.id === second.entryId)!
      expect(calls.map((call) => call.providerKind)).toEqual(['siliconflow'])
      expect(entry.transcript?.providerKind).toBe('siliconflow')
      expect(entry.transcript?.hotwordPlan).toBeUndefined()
      const health = await e.service.health(true)
      const tencent = health.transcription.find((item) => item.kind === 'tencent-asr')!
      expect(tencent.freeQuotaEstimate).toEqual({
        month: expect.stringMatching(/^\d{4}-\d{2}$/),
        seconds: 36000,
        freeSeconds: 36000,
      })
    } finally {
      await e.cleanup()
    }
  })

  it('treats a malformed Tencent credential bundle as unconfigured and still uses the backup', async () => {
    const calls: CapturedTranscribeCall[] = []
    const e = await makeTestEnv({
      runtime: {
        resolveCredential: async (ref) =>
          ref === TENCENT_REF ? 'not-json-at-all' : ref === SILICONFLOW.credentialRef ? 'test-key' : undefined,
        transcribeAudio: async (req) => {
          calls.push({ providerKind: req.provider.kind, providerId: req.provider.id, label: req.provider.label })
          return {
            text: '备用结果。',
            providerId: req.provider.id,
            providerLabel: req.provider.label,
            model: req.provider.model,
          }
        },
      },
    })
    try {
      const { entryId } = await importOne(e)
      await waitFor(e)
      const report = await e.service.health(true)
      const tencent = report.transcription.find((item) => item.kind === 'tencent-asr')!
      expect(tencent.configured).toBe(false)
      expect(tencent.credentialResolvable).toBe(false)
      expect(tencent.status).toBe('unconfigured')
      expect(calls.map((call) => call.providerKind)).toEqual(['siliconflow'])
      expect(e.store.snapshot().entries.find((item) => item.id === entryId)?.transcript?.providerKind).toBe('siliconflow')
    } finally {
      await e.cleanup()
    }
  })

  it('validates Tencent engine settings and probes credentials read-only', async () => {
    const requests: Array<{ action: string; headers: Record<string, string>; body: Record<string, unknown> }> = []
    let failProbe = false
    const e = await makeTestEnv({
      runtime: {
        resolveCredential: async (ref) => (ref === TENCENT_REF ? TENCENT_CREDENTIAL : undefined),
        fetchImpl: (async (_input: string | URL | Request, init?: RequestInit) => {
          const headers = (init?.headers ?? {}) as Record<string, string>
          const normalized: Record<string, string> = {}
          for (const [key, value] of Object.entries(headers)) normalized[key.toLowerCase()] = String(value)
          const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {}
          requests.push({ action: normalized['x-tc-action'] ?? '', headers: normalized, body })
          if (failProbe) {
            return new Response(
              JSON.stringify({ Response: { RequestId: 'probe-fail', Error: { Code: 'AuthFailure.SecretIdNotFound', Message: 'bad key' } } }),
              { status: 200, headers: { 'content-type': 'application/json' } },
            )
          }
          return new Response(JSON.stringify({ Response: { RequestId: 'probe-ok', VocabList: [], TotalCount: 0 } }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        }) as typeof fetch,
      },
    })
    try {
      await expect(
        e.service.updateSettings({
          patch: { transcription: { providers: [tencentConfig({ model: '16k_zh_en_2.0' })] } },
        }),
      ).rejects.toMatchObject({ category: 'invalid-request' })

      const saved = await e.service.updateSettings({
        patch: {
          transcription: {
            providers: [
              tencentConfig({ model: '16k_zh-PY', baseUrl: '' }),
              { ...SILICONFLOW },
            ],
          },
        },
      })
      const provider = saved.settings.transcription.providers[0]!
      expect(provider.kind).toBe('tencent-asr')
      expect(provider.model).toBe('16k_zh-PY')
      expect(provider.baseUrl).toBe('https://asr.tencentcloudapi.com')
      expect(provider.language).toBeUndefined()

      const ok = await e.service.testProvider('tencent-cloud-asr')
      expect(ok.provider.status).toBe('ready')
      expect(ok.provider.message).toContain('未提交音频')
      expect(requests).toHaveLength(1)
      expect(requests[0]!.action).toBe('GetAsrVocabList')
      expect(requests[0]!.headers['authorization']).toMatch(/^TC3-HMAC-SHA256 /)
      expect(requests[0]!.headers['authorization']).not.toContain('secret-value')
      expect(requests[0]!.body).toEqual({ Offset: 0, Limit: 1 })

      failProbe = true
      const failed = await e.service.testProvider('tencent-cloud-asr')
      expect(failed.provider.status).toBe('auth-failed')
      expect(failed.provider.message).toContain('腾讯云凭据')
    } finally {
      await e.cleanup()
    }
  })

  it('rejects Tencent provider settings with malformed or non-free engines', async () => {
    const e = await makeTestEnv()
    try {
      for (const model of ['16k_zh_en', '16k_zh_en_2.0', 'bigmodel', 'unknown']) {
        await expect(
          e.service.updateSettings({ patch: { transcription: { providers: [tencentConfig({ model })] } } }),
        ).rejects.toBeInstanceOf(ServiceError)
      }
    } finally {
      await e.cleanup()
    }
  })
})

describe('v4 → v5 library migration', () => {
  it('seeds Tencent as the primary provider once and adds an empty vocabulary', () => {
    const base = emptyLibrary('2026-12-01T00:00:00.000Z')
    delete (base as { asrVocabulary?: unknown }).asrVocabulary
    const old = {
      ...base,
      schemaVersion: 4,
      settings: { ...base.settings, transcription: { providers: [{ ...SILICONFLOW }] } },
    }
    const migrated = normalizeLoaded(old, '2026-12-18T00:00:00.000Z')
    expect(migrated.schemaVersion).toBe(5)
    expect(migrated.asrVocabulary).toEqual([])
    expect(migrated.settings.transcription.providers.map((item) => item.kind)).toEqual(['tencent-asr', 'siliconflow'])
    expect(migrated.settings.transcription.providers[0]).toMatchObject({
      id: 'tencent-cloud-asr',
      baseUrl: 'https://asr.tencentcloudapi.com',
      model: '16k_zh',
      credentialRef: TENCENT_REF,
      enabled: true,
    })

    // A v5 library that intentionally has no providers must not be re-seeded on load.
    const v5 = normalizeLoaded(
      {
        ...migrated,
        schemaVersion: 5,
        settings: { ...migrated.settings, transcription: { providers: [] } },
      },
      '2026-12-18T00:00:00.000Z',
    )
    expect(v5.settings.transcription.providers).toEqual([])

    // Already-migrated providers are not duplicated.
    const again = normalizeLoaded(
      { ...migrated, schemaVersion: 5 },
      '2026-12-18T00:00:00.000Z',
    )
    expect(again.settings.transcription.providers.map((item) => item.kind)).toEqual(['tencent-asr', 'siliconflow'])

    // Malformed vocabulary rows are dropped; valid rows survive.
    const withVocab = normalizeLoaded(
      {
        ...migrated,
        schemaVersion: 5,
        asrVocabulary: [
          { term: 'DeepSeek', normalized: 'deepseek', sources: ['title', 'bogus'], seenCount: 2, injected: 1, hits: 1, firstSeenAt: 'a', lastSeenAt: 'b' },
          { term: 'bad', normalized: 'bad', sources: [] },
          'not an object',
        ],
      },
      '2026-12-18T00:00:00.000Z',
    )
    expect(withVocab.asrVocabulary).toHaveLength(1)
    expect(withVocab.asrVocabulary[0]).toMatchObject({
      term: 'DeepSeek',
      normalized: 'deepseek',
      sources: ['title'],
      seenCount: 2,
      injected: 1,
      hits: 1,
    })
  })

  it('upgrades a real schema-v4 sharded library on disk, seeding Tencent once', async () => {
    const e = await makeTestEnv()
    try {
      await e.service.updateSettings({
        patch: { transcription: { providers: [{ ...SILICONFLOW }] } },
      })
      await e.store.close()
      const manifestPath = join(e.dataDir, 'manifest.json')
      const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as Record<string, unknown>
      manifest.schemaVersion = 4
      await writeFile(manifestPath, JSON.stringify(manifest, null, 2), 'utf8')
      const settingsPath = join(e.dataDir, 'settings.json')
      const settingsBlob = JSON.parse(await readFile(settingsPath, 'utf8')) as { settings: { transcription: { providers: unknown[] } } }
      expect(settingsBlob.settings.transcription.providers).toHaveLength(1)

      const reopened = await LibraryStore.open({ dataDir: e.dataDir, durable: false })
      try {
        const snapshot = reopened.snapshot()
        expect(snapshot.schemaVersion).toBe(5)
        expect(snapshot.asrVocabulary).toEqual([])
        expect(snapshot.settings.transcription.providers.map((item) => item.kind)).toEqual(['tencent-asr', 'siliconflow'])
        expect(snapshot.settings.transcription.providers[0]).toMatchObject({
          id: 'tencent-cloud-asr',
          baseUrl: 'https://asr.tencentcloudapi.com',
          model: '16k_zh',
          credentialRef: TENCENT_REF,
        })
        const upgradedManifest = JSON.parse(await readFile(manifestPath, 'utf8')) as { schemaVersion: number }
        expect(upgradedManifest.schemaVersion).toBe(5)
        // Vocabulary shard is written on upgrade so the new catalog exists on disk.
        const vocab = JSON.parse(await readFile(join(e.dataDir, 'catalogs', 'asr-vocabulary.json'), 'utf8')) as {
          terms: unknown[]
        }
        expect(vocab.terms).toEqual([])
      } finally {
        await reopened.close()
      }
    } finally {
      await e.cleanup()
    }
  })
})
