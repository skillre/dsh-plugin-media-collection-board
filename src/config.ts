/**
 * Plugin configuration and data-directory resolution.
 *
 * One DSH user profile owns one local library. The directory follows
 * `DSH_PROFILE_DIR` when the harness sets it, then `DSH_HOME`, and only then
 * falls back to `~/.dsh`. An explicit `dataDir` in the row config wins.
 * Isolated test profiles therefore never read or clobber the real library.
 */

import Schema from '@deepseek-ai/schemastery'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, resolve } from 'node:path'

export const DATA_DIR_NAME = 'media-collection-board'

export interface CollectionConfig {
  /** Empty follows the DSH profile/home. Non-empty must be absolute or start with ~/. */
  dataDir: string
  /** Register the collection tools on the Host tool registry. */
  enableTools: boolean
  /** Run the "internal Douyin share page reachable" health probe. */
  enableNetworkChecks: boolean
}

export const Config: Schema<CollectionConfig> = Schema.object({
  dataDir: Schema.string().default(''),
  enableTools: Schema.boolean().default(true),
  enableNetworkChecks: Schema.boolean().default(true),
})

export function resolveConfig(raw: unknown = {}): CollectionConfig {
  return Config(raw as CollectionConfig) as CollectionConfig
}

function expandHome(value: string, home: string): string {
  if (value === '~') return home
  if (value.startsWith('~/')) return join(home, value.slice(2))
  return value
}

/**
 * Resolve the single library directory for this deployment.
 *
 * Throws when an explicit relative directory is configured: silently resolving
 * it against the process cwd would create a separate library per workspace,
 * which is exactly what the design forbids.
 */
export function resolveDataDir(
  configured: string,
  env: NodeJS.ProcessEnv,
  home: string,
  argv: readonly string[] = [],
): string {
  const value = configured.trim()
  if (value !== '') {
    const expanded = expandHome(value, home)
    if (!isAbsolute(expanded)) {
      throw new Error(
        `media-collection-board dataDir must be absolute (got ${JSON.stringify(configured)}); ` +
          'a relative path would create a separate library per workspace.',
      )
    }
    return resolve(expanded).replace(/\/+$/, '')
  }
  const dshHomeRaw = env['DSH_HOME']?.trim()
  const dshHome = dshHomeRaw !== undefined && dshHomeRaw !== '' ? dshHomeRaw.replace(/\/+$/, '') : undefined
  // A shell spawned by one DSH profile may keep that profile's DSH_PROFILE_DIR
  // while the user boots ANOTHER profile with `dsh --profile <name>`. The CLI
  // argument describes the profile that is actually mounting this plugin, so it
  // wins over inherited environment. (The Desktop app has no --profile argv and
  // uses the harness-provided DSH_PROFILE_DIR as before.)
  const profileIndex = argv.indexOf('--profile')
  const profileArg = profileIndex >= 0 ? argv[profileIndex + 1]?.trim() : undefined
  if (profileArg !== undefined && profileArg !== '') {
    const base =
      dshHome ??
      (env['DSH_PROFILE_DIR']?.trim() !== undefined && env['DSH_PROFILE_DIR']!.trim() !== ''
        ? dirname(dirname(env['DSH_PROFILE_DIR']!.trim().replace(/\/+$/, '')))
        : join(home.replace(/\/+$/, ''), '.dsh'))
    return join(base, 'profiles', profileArg, DATA_DIR_NAME)
  }
  const profileDir = env['DSH_PROFILE_DIR']?.trim()
  if (profileDir !== undefined && profileDir !== '') {
    return join(profileDir.replace(/\/+$/, ''), DATA_DIR_NAME)
  }
  if (dshHome !== undefined) {
    return join(dshHome, DATA_DIR_NAME)
  }
  return join(home.replace(/\/+$/, ''), '.dsh', DATA_DIR_NAME)
}

export function defaultDataDir(env: NodeJS.ProcessEnv = process.env, home: string = homedir()): string {
  return resolveDataDir('', env, home)
}
