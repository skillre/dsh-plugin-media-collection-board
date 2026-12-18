import { describe, expect, it } from 'vitest'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  CREDENTIAL_REF_NAME_PATTERN,
  credentialRefForId,
  isManagedCredentialRef,
  isValidCredentialRef,
  migrateLegacyCredentialRef,
} from '../src/types.js'
import {
  LibraryStore,
  defaultSettings,
  emptyLibrary,
  migrateStoredCredentialRefs,
  type LibraryData,
} from '../src/store.js'
import { ServiceError } from '../src/service.js'
import { BACKUP_PROVIDER, SILICONFLOW, makeTestEnv } from './helpers.js'

function legacyLibrary(): LibraryData {
  const data = emptyLibrary('2026-12-15T00:00:00.000Z')
  data.settings.transcription.providers = [
    { ...SILICONFLOW, credentialRef: 'media-collection-board:siliconflow' },
    { ...BACKUP_PROVIDER, credentialRef: 'media-collection-board:backup' },
    { ...BACKUP_PROVIDER, id: 'shared-other-plugin', label: '其他插件引用', credentialRef: 'DEEPSEEK_API_KEY' },
  ]
  data.settings.collection.external = {
    enabled: true,
    baseUrl: 'https://collect.example.test',
    credentialRef: 'media-collection-board:ext',
  }
  return data
}

describe('credential reference names', () => {
  it('uses DSH-compatible POSIX names for defaults and generated providers', () => {
    const defaults = defaultSettings().transcription.providers
    const provider = defaults.find((item) => item.id === 'siliconflow')!
    expect(provider.credentialRef).toBe('MEDIA_COLLECTION_BOARD_SILICONFLOW')
    expect(CREDENTIAL_REF_NAME_PATTERN.test(provider.credentialRef)).toBe(true)
    expect(isManagedCredentialRef(provider.credentialRef)).toBe(true)
    const tencent = defaults.find((item) => item.kind === 'tencent-asr')!
    expect(tencent.credentialRef).toBe('MEDIA_COLLECTION_BOARD_TENCENT_ASR')
    expect(CREDENTIAL_REF_NAME_PATTERN.test(tencent.credentialRef)).toBe(true)

    expect(credentialRefForId('custom-ab12')).toBe('MEDIA_COLLECTION_BOARD_CUSTOM_AB12')
    expect(credentialRefForId('custom-ab12')).toBe(credentialRefForId('custom-ab12'))
    expect(isValidCredentialRef(credentialRefForId('中文 id'))).toBe(true)
    expect(migrateLegacyCredentialRef('media-collection-board:custom-ab12')).toBe('MEDIA_COLLECTION_BOARD_CUSTOM_AB12')
    expect(migrateLegacyCredentialRef('media-collection-board:')).toBe('MEDIA_COLLECTION_BOARD_DEFAULT')
    expect(migrateLegacyCredentialRef('DEEPSEEK_API_KEY')).toBeUndefined()

    expect(isManagedCredentialRef('DEEPSEEK_API_KEY')).toBe(false)
    expect(isManagedCredentialRef('MEDIA_COLLECTION_BOARD_BAD-NAME')).toBe(false)
    expect(isValidCredentialRef('media-collection-board:siliconflow')).toBe(false)
  })

  it('rejects invalid credential refs at settings and credential entry points', async () => {
    const e = await makeTestEnv()
    try {
      const base = {
        ...SILICONFLOW,
        enabled: true,
        baseUrl: 'https://transcribe.example.test/v1/audio/transcriptions',
        model: 'm',
      }
      await expect(
        e.service.updateSettings({
          patch: { transcription: { providers: [{ ...base, credentialRef: 'media-collection-board:siliconflow' }] } },
        }),
      ).rejects.toBeInstanceOf(ServiceError)
      await expect(
        e.service.updateSettings({
          patch: { transcription: { providers: [{ ...base, credentialRef: 'MEDIA_COLLECTION_BOARD_BAD-NAME' }] } },
        }),
      ).rejects.toBeInstanceOf(ServiceError)
      await expect(
        e.service.updateSettings({
          patch: {
            collection: {
              external: {
                enabled: true,
                baseUrl: 'https://collect.example.test',
                credentialRef: 'MEDIA_COLLECTION_BOARD_BAD-NAME',
              },
            },
          },
        }),
      ).rejects.toBeInstanceOf(ServiceError)
      await expect(e.service.setCredential('media-collection-board:siliconflow', 'secret')).rejects.toBeInstanceOf(ServiceError)
      await expect(e.service.setCredential('DEEPSEEK_API_KEY', 'secret')).rejects.toBeInstanceOf(ServiceError)
      await expect(e.service.clearCredential('media-collection-board:siliconflow')).rejects.toBeInstanceOf(ServiceError)

      const view = await e.service.updateSettings({
        patch: {
          transcription: {
            providers: [{ ...base, id: 'custom-new', label: '自定义', credentialRef: '' }],
          },
        },
      })
      expect(view.settings.transcription.providers[0]!.credentialRef).toBe('MEDIA_COLLECTION_BOARD_CUSTOM_NEW')
      expect(isManagedCredentialRef(view.settings.transcription.providers[0]!.credentialRef)).toBe(true)
      expect(view.credentialRefs).toContain('MEDIA_COLLECTION_BOARD_CUSTOM_NEW')
    } finally {
      await e.cleanup()
    }
  })

  it('migrates legacy library refs, persists them and moves credential entries', async () => {
    const credentials = new Map<string, string>([
      ['media-collection-board:siliconflow', 'stale-legacy'],
      ['MEDIA_COLLECTION_BOARD_SILICONFLOW', 'current-valid'],
      ['media-collection-board:backup', 'legacy-backup'],
      ['DEEPSEEK_API_KEY', 'other-plugin-secret'],
    ])
    const e = await makeTestEnv({
      beforeOpen: async (dataDir) => {
        await writeFile(join(dataDir, 'library.json'), JSON.stringify(legacyLibrary(), null, 2))
      },
      runtime: {
        resolveCredential: async (ref) => credentials.get(ref),
        setCredential: async (ref, value) => {
          credentials.set(ref, value)
        },
        unsetCredential: async (ref) => {
          credentials.delete(ref)
        },
      },
    })
    try {
      expect(e.store.credentialRefMigrations).toHaveLength(3)
      expect(e.service.data.settings.transcription.providers.map((provider) => provider.credentialRef)).toEqual([
        'MEDIA_COLLECTION_BOARD_SILICONFLOW',
        'MEDIA_COLLECTION_BOARD_BACKUP',
        'DEEPSEEK_API_KEY',
      ])
      expect(e.service.data.settings.collection.external?.credentialRef).toBe('MEDIA_COLLECTION_BOARD_EXT')

      // An already-repaired valid entry wins; the legacy alias is still removed.
      expect(credentials.get('MEDIA_COLLECTION_BOARD_SILICONFLOW')).toBe('current-valid')
      expect(credentials.has('media-collection-board:siliconflow')).toBe(false)
      // A value that only exists under the legacy name is copied, then unset.
      expect(credentials.get('MEDIA_COLLECTION_BOARD_BACKUP')).toBe('legacy-backup')
      expect(credentials.has('media-collection-board:backup')).toBe(false)
      // Valid refs from other namespaces are never touched.
      expect(credentials.get('DEEPSEEK_API_KEY')).toBe('other-plugin-secret')

      const disk = JSON.parse(await readFile(join(e.dataDir, 'settings.json'), 'utf8')) as {
        settings: LibraryData['settings']
      }
      expect(disk.settings.transcription.providers[0]!.credentialRef).toBe('MEDIA_COLLECTION_BOARD_SILICONFLOW')
      expect(disk.settings.collection.external?.credentialRef).toBe('MEDIA_COLLECTION_BOARD_EXT')

      const reopened = await LibraryStore.open({ dataDir: e.dataDir })
      expect(reopened.credentialRefMigrations).toEqual([])
      await reopened.close()
    } finally {
      await e.cleanup()
    }
  })

  it('still migrates library refs when the credentials service is absent', async () => {
    const e = await makeTestEnv({
      beforeOpen: async (dataDir) => {
        await writeFile(join(dataDir, 'library.json'), JSON.stringify(legacyLibrary(), null, 2))
      },
      runtime: {
        resolveCredential: undefined,
        setCredential: undefined,
        unsetCredential: undefined,
      },
    })
    try {
      expect(e.service.data.settings.transcription.providers[0]!.credentialRef).toBe('MEDIA_COLLECTION_BOARD_SILICONFLOW')
      expect(e.store.credentialRefMigrations).toHaveLength(3)
    } finally {
      await e.cleanup()
    }
  })

  it('disambiguates colliding legacy names deterministically', () => {
    const data = emptyLibrary('2026-12-15T00:00:00.000Z')
    data.settings.transcription.providers = [
      { ...SILICONFLOW, id: 'a', credentialRef: 'media-collection-board:foo-bar' },
      { ...SILICONFLOW, id: 'b', credentialRef: 'media-collection-board:foo_bar' },
    ]
    const migrations = migrateStoredCredentialRefs(data)
    const refs = data.settings.transcription.providers.map((provider) => provider.credentialRef)
    expect(new Set(refs).size).toBe(2)
    expect(refs.every(isValidCredentialRef)).toBe(true)
    expect(refs.every(isManagedCredentialRef)).toBe(true)
    expect(migrations).toHaveLength(2)
    expect(new Set(migrations.map((migration) => migration.to)).size).toBe(2)
    expect(refs[0]).toBe('MEDIA_COLLECTION_BOARD_FOO_BAR')
    expect(refs[1]).toMatch(/^MEDIA_COLLECTION_BOARD_FOO_BAR_[0-9A-F]{8}$/)
  })
})
