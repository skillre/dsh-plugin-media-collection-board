/**
 * Settings page (shown inside the main panel, replacing the board content).
 * Four groups: 采集与转写 / 模型与智能 / 数据与临时媒体 / 运行环境, with a
 * permanent health summary built from `snapshot.health`.
 *
 * Secrets are write-only: the password field never receives a stored value and
 * is cleared right after `setCredential` succeeds.
 */
import React from 'react'
import type { CollectionApi } from './api.js'
import { CREDENTIAL_PREFIX, TENCENT_TRANSCRIPTION_ENGINES, credentialRefForId } from '../types.js'
import type {
  CapabilityLine,
  ExternalCollectionConfig,
  HealthCheckItem,
  LibrarySnapshot,
  ModelOption,
  NextAction,
  Settings,
  SuggestionModelSetting,
  TranscriptionProviderConfig,
} from '../types.js'
import { IconArrowLeft, IconCardBookmark, IconCopy, IconRefresh } from './icons.js'
import {
  copyText,
  errorMessage,
  formatDateTimeShort,
  nextActionToSettings,
  randomId,
  type SettingsGroupId,
} from './logic.js'

export interface SettingsPageProps {
  api: CollectionApi
  snapshot: LibrarySnapshot
  initialGroup?: SettingsGroupId
  onBack: () => void
  onChanged: () => void | Promise<void>
  onAddContent?: () => void
  /** Host directory picker when the client service is available. */
  pickDirectory?: () => Promise<string | null>
}

const GROUPS: { id: SettingsGroupId; label: string; sub: string; eyebrow: string; desc: string }[] = [
  {
    id: 'collection',
    label: '采集与转写',
    sub: '抖音采集 · 语音转写',
    eyebrow: 'COLLECTION & TRANSCRIPTION',
    desc: '配置抖音采集与语音转写的主备服务：先看哪项可用，再处理在哪里配置、出了事怎么换路。',
  },
  {
    id: 'models',
    label: '模型与智能',
    sub: '自动归类 · 标签 · 标题',
    eyebrow: 'MODELS & INTELLIGENCE',
    desc: '让自动归类、AI 内容标签与标题提炼跟随 DSH 默认模型，或为智能整理单独指定模型。',
  },
  {
    id: 'data',
    label: '数据与临时媒体',
    sub: '存储 · 清理 · 删除后果',
    eyebrow: 'DATA & TEMPORARY MEDIA',
    desc: '资料库与临时媒体都留在本机 DSH 数据目录。这里可以查路径、清理临时文件，并了解删除与清理的边界。',
  },
  {
    id: 'environment',
    label: '运行环境',
    sub: '依赖 · 能力自检',
    eyebrow: 'RUNTIME & DIAGNOSTICS',
    desc: '检查采集、转写、模型与本地数据环境的实际状态，按可执行的下一步补齐依赖或重新检测。',
  },
]

export function providerStatusLabel(status: string | undefined): string {
  switch (status) {
    case 'ready':
      return '可用'
    case 'unconfigured':
      return '未配置'
    case 'auth-failed':
      return '密钥无效或缺失'
    case 'unreachable':
      return '无法连接'
    case 'missing-dependency':
      return '缺少依赖'
    case 'unchecked':
      return '未检测'
    default:
      return status || '未知'
  }
}

function providerStatusTone(status: string | undefined): 'ok' | 'warn' | 'muted' {
  if (status === 'ready') return 'ok'
  if (status === 'auth-failed' || status === 'unreachable' || status === 'missing-dependency') return 'warn'
  return 'muted'
}

export function capabilityStateLabel(state: string | undefined): string {
  switch (state) {
    case 'ready':
      return '可用'
    case 'unconfigured':
      return '未配置'
    case 'unavailable':
      return '不可用'
    case 'unsupported':
      return '不支持'
    default:
      return state || '未知'
  }
}

function capabilityTone(state: string | undefined): 'ok' | 'warn' | 'muted' {
  if (state === 'ready') return 'ok'
  if (state === 'unavailable' || state === 'unsupported') return 'warn'
  return 'muted'
}

export function healthItemLabel(status: string | undefined): string {
  if (status === 'ok') return '通过'
  if (status === 'needs-action') return '需处理'
  return '未检查'
}

export function healthItemTone(status: string | undefined): 'ok' | 'warn' | 'muted' {
  if (status === 'ok') return 'ok'
  if (status === 'needs-action') return 'warn'
  return 'muted'
}

function builtinDouyinLabel(status: string | undefined): string {
  if (status === 'ok') return '内置链路可用'
  if (status === 'degraded') return '内置链路失效 · 可配置备用采集'
  return '未检查'
}

function modelLabelOf(option: ModelOption | undefined, fallback?: SuggestionModelSetting): string {
  if (option) {
    const bits = [option.providerLabel || option.provider, option.label || option.model]
    if (option.reasoningEffort) bits.push(option.reasoningEffort)
    return bits.filter(Boolean).join(' · ')
  }
  if (fallback && (fallback.provider || fallback.model)) return `${fallback.provider ?? ''} / ${fallback.model ?? ''}`.trim()
  return '未指定'
}

function sameModel(option: ModelOption, setting: SuggestionModelSetting): boolean {
  return (
    option.provider === setting.provider &&
    option.model === setting.model &&
    (option.reasoningEffort ?? '') === (setting.reasoningEffort ?? '')
  )
}

function cloneProviders(list: TranscriptionProviderConfig[] | undefined): TranscriptionProviderConfig[] {
  return (list ?? []).map((provider) => ({ ...provider }))
}

interface ExternalDraft {
  enabled: boolean
  label: string
  baseUrl: string
  credentialRef: string
  timeoutMs: string
}

function externalDraftFrom(settings: Settings): ExternalDraft {
  const ext = settings?.collection?.external
  return {
    enabled: ext?.enabled === true,
    label: ext?.label ?? '',
    baseUrl: ext?.baseUrl ?? '',
    credentialRef: ext?.credentialRef ?? '',
    timeoutMs: typeof ext?.timeoutMs === 'number' ? String(ext.timeoutMs) : '',
  }
}

export function SettingsPage(props: SettingsPageProps): React.ReactElement {
  const { api, snapshot } = props
  const settings = snapshot.settings
  const health = snapshot.health
  const maintenance = snapshot.maintenance
  const models = snapshot.models

  const [group, setGroup] = React.useState<SettingsGroupId>(props.initialGroup ?? 'collection')
  React.useEffect(() => {
    if (props.initialGroup) setGroup(props.initialGroup)
  }, [props.initialGroup])

  // ---- collection: transcription providers draft ----
  const [providers, setProviders] = React.useState<TranscriptionProviderConfig[]>(() =>
    cloneProviders(settings.transcription?.providers),
  )
  const [providersDirty, setProvidersDirty] = React.useState(false)
  const [providersSave, setProvidersSave] = React.useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [providersError, setProvidersError] = React.useState('')
  const providersRef = React.useRef(providers)
  providersRef.current = providers

  React.useEffect(() => {
    if (!providersDirty) setProviders(cloneProviders(snapshot.settings.transcription?.providers))
  }, [snapshot.settings.transcription, providersDirty])

  // ---- collection: external collection service draft ----
  const [ext, setExt] = React.useState<ExternalDraft>(() => externalDraftFrom(settings))
  const [extDirty, setExtDirty] = React.useState(false)
  const [extSave, setExtSave] = React.useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [extError, setExtError] = React.useState('')

  React.useEffect(() => {
    if (!extDirty) setExt(externalDraftFrom(snapshot.settings))
  }, [snapshot.settings.collection, snapshot.settings, extDirty])

  // ---- collection: credentials / tests ----
  const [secretInputs, setSecretInputs] = React.useState<Record<string, string>>({})
  const [tencentSecretInputs, setTencentSecretInputs] = React.useState<
    Record<string, { secretId: string; secretKey: string }>
  >({})
  const [credentialBusy, setCredentialBusy] = React.useState<string | null>(null)
  const [credentialNotice, setCredentialNotice] = React.useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [testBusy, setTestBusy] = React.useState<string | null>(null)
  const [testResults, setTestResults] = React.useState<Record<string, { ok: boolean; text: string }>>({})

  // ---- health / cleanup ----
  const [healthBusy, setHealthBusy] = React.useState<string | null>(null)
  const [healthNotice, setHealthNotice] = React.useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [cleanupBusy, setCleanupBusy] = React.useState(false)
  const [cleanupNotice, setCleanupNotice] = React.useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [copiedKey, setCopiedKey] = React.useState<string | null>(null)

  // ---- conversation working directory ----
  const [workspaceDraft, setWorkspaceDraft] = React.useState(settings.conversationWorkspace?.root ?? '')
  const [workspaceBusy, setWorkspaceBusy] = React.useState(false)
  const [workspaceNotice, setWorkspaceNotice] = React.useState<{ tone: 'ok' | 'error'; text: string } | null>(null)

  React.useEffect(() => {
    setWorkspaceDraft(snapshot.settings.conversationWorkspace?.root ?? '')
  }, [snapshot.settings.conversationWorkspace?.root])

  // ---- models ----
  const [modelSave, setModelSave] = React.useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [modelError, setModelError] = React.useState('')

  const copyKey = async (key: string, text: string): Promise<void> => {
    const ok = await copyText(text)
    if (ok) {
      setCopiedKey(key)
      setTimeout(() => setCopiedKey((current) => (current === key ? null : current)), 2000)
    } else {
      setHealthNotice({ tone: 'error', text: '复制失败，请手动选择文本复制。' })
    }
  }

  const bindWorkspaceRoot = async (rootArg?: string): Promise<void> => {
    if (workspaceBusy) return
    const root = (rootArg ?? workspaceDraft).trim()
    if (root === '') {
      setWorkspaceNotice({ tone: 'error', text: '请填写对话工作目录的绝对路径，或使用「选择目录…」。' })
      return
    }
    setWorkspaceBusy(true)
    setWorkspaceNotice(null)
    try {
      const result = await api.bindConversationWorkspace(root)
      if (result.workspace?.root) setWorkspaceDraft(result.workspace.root)
      setWorkspaceNotice({ tone: 'ok', text: '已绑定对话工作目录。之后的收藏对话会使用它；已有对话和目录不会移动。' })
      await props.onChanged()
    } catch (err) {
      setWorkspaceNotice({ tone: 'error', text: errorMessage(err) })
    } finally {
      setWorkspaceBusy(false)
    }
  }

  const chooseWorkspaceRoot = async (): Promise<void> => {
    if (!props.pickDirectory || workspaceBusy) return
    try {
      const picked = await props.pickDirectory()
      if (picked) await bindWorkspaceRoot(picked)
    } catch (err) {
      setWorkspaceNotice({ tone: 'error', text: errorMessage(err) })
    }
  }

  const clearWorkspaceRoot = async (): Promise<void> => {
    if (workspaceBusy) return
    setWorkspaceBusy(true)
    setWorkspaceNotice(null)
    try {
      await api.clearConversationWorkspace()
      setWorkspaceDraft('')
      setWorkspaceNotice({ tone: 'ok', text: '已解除绑定。已有对话、工作目录和 DSH 工作区都保留。' })
      await props.onChanged()
    } catch (err) {
      setWorkspaceNotice({ tone: 'error', text: errorMessage(err) })
    } finally {
      setWorkspaceBusy(false)
    }
  }

  // ---- provider editing ----
  const patchProvider = (index: number, patch: Partial<TranscriptionProviderConfig>): void => {
    setProviders((prev) => prev.map((provider, i) => (i === index ? { ...provider, ...patch } : provider)))
    setProvidersDirty(true)
    setProvidersSave('idle')
    setProvidersError('')
  }

  const moveProvider = (index: number, direction: -1 | 1): void => {
    setProviders((prev) => {
      const target = index + direction
      if (target < 0 || target >= prev.length) return prev
      const next = prev.slice()
      const tmp = next[index]
      next[index] = next[target]
      next[target] = tmp
      return next
    })
    setProvidersDirty(true)
    setProvidersSave('idle')
  }

  const removeProvider = (index: number): void => {
    setProviders((prev) => prev.filter((_, i) => i !== index))
    setProvidersDirty(true)
    setProvidersSave('idle')
  }

  const addCustomProvider = (): void => {
    const suffix = randomId('x').replace(/^x-/, '').replace(/[^a-z0-9]/gi, '').slice(0, 8) || String(Date.now())
    const next: TranscriptionProviderConfig = {
      id: 'custom-' + suffix,
      kind: 'openai-compatible',
      label: '自定义转写',
      enabled: false,
      baseUrl: '',
      model: '',
      language: '',
      credentialRef: credentialRefForId('custom-' + suffix),
    }
    setProviders((prev) => [...prev, next])
    setProvidersDirty(true)
    setProvidersSave('idle')
  }

  const saveProviders = async (): Promise<void> => {
    if (providersSave === 'saving') return
    setProvidersSave('saving')
    setProvidersError('')
    try {
      const clean = providersRef.current.map((provider) => {
        const isTencent = provider.kind === 'tencent-asr'
        return {
          id: provider.id.trim(),
          kind: provider.kind,
          label: provider.label.trim(),
          enabled: provider.enabled === true,
          baseUrl: isTencent ? provider.baseUrl.trim() || 'https://asr.tencentcloudapi.com' : provider.baseUrl.trim(),
          model: isTencent ? provider.model.trim() || '16k_zh' : provider.model.trim(),
          language:
            !isTencent && provider.language && provider.language.trim() !== '' ? provider.language.trim() : undefined,
          credentialRef: provider.credentialRef.trim(),
          timeoutMs: provider.timeoutMs,
        }
      })
      await api.updateSettings({ patch: { transcription: { providers: clean } } })
      setProvidersDirty(false)
      setProvidersSave('saved')
      await props.onChanged()
    } catch (err) {
      setProvidersSave('error')
      setProvidersError(errorMessage(err))
    }
  }

  // ---- credential actions ----
  const setNotice = (tone: 'ok' | 'error', text: string): void => {
    setCredentialNotice({ tone, text })
  }

  const saveSecret = async (provider: TranscriptionProviderConfig): Promise<void> => {
    const ref = provider.credentialRef.trim()
    const value = secretInputs[provider.id] ?? ''
    if (ref === '') {
      setNotice('error', '请先填写这条转写服务的「凭据引用名」，再保存密钥。')
      return
    }
    if (value.trim() === '') {
      setNotice('error', '请输入要保存的密钥。密钥保存后不会在页面回显。')
      return
    }
    if (credentialBusy) return
    setCredentialBusy(provider.id + ':set')
    setCredentialNotice(null)
    try {
      await api.setCredential({ ref, value })
      setSecretInputs((prev) => {
        const next = { ...prev }
        delete next[provider.id]
        return next
      })
      setNotice('ok', `已保存密钥到「${ref}」，页面不会回显密钥内容。`)
      await props.onChanged()
    } catch (err) {
      setNotice('error', errorMessage(err))
    } finally {
      setCredentialBusy(null)
    }
  }

  const saveTencentSecret = async (provider: TranscriptionProviderConfig): Promise<void> => {
    const ref = provider.credentialRef.trim()
    const draft = tencentSecretInputs[provider.id] ?? { secretId: '', secretKey: '' }
    if (ref === '') {
      setNotice('error', '请先填写这条转写服务的「凭据引用名」，再保存腾讯云密钥。')
      return
    }
    if (draft.secretId.trim() === '' || draft.secretKey.trim() === '') {
      setNotice('error', '请同时填写腾讯云 SecretId 与 SecretKey。')
      return
    }
    if (credentialBusy) return
    setCredentialBusy(provider.id + ':set')
    setCredentialNotice(null)
    try {
      await api.setCredential({
        ref,
        value: JSON.stringify({ secretId: draft.secretId.trim(), secretKey: draft.secretKey.trim() }),
      })
      setTencentSecretInputs((prev) => {
        const next = { ...prev }
        delete next[provider.id]
        return next
      })
      setNotice('ok', `已把腾讯云 SecretId / SecretKey 保存到「${ref}」，页面不会回显密钥内容。`)
      await props.onChanged()
    } catch (err) {
      setNotice('error', errorMessage(err))
    } finally {
      setCredentialBusy(null)
    }
  }

  const clearSecret = async (provider: TranscriptionProviderConfig): Promise<void> => {
    const ref = provider.credentialRef.trim()
    if (ref === '') {
      setNotice('error', '这条转写服务还没有凭据引用名。')
      return
    }
    if (credentialBusy) return
    setCredentialBusy(provider.id + ':clear')
    setCredentialNotice(null)
    try {
      await api.clearCredential({ ref })
      setNotice('ok', `已清除密钥引用「${ref}」。相关转写能力将显示为未配置，直到重新填入密钥。`)
      await props.onChanged()
    } catch (err) {
      setNotice('error', errorMessage(err))
    } finally {
      setCredentialBusy(null)
    }
  }

  const testProvider = async (provider: TranscriptionProviderConfig): Promise<void> => {
    if (testBusy) return
    setTestBusy(provider.id)
    setTestResults((prev) => {
      const next = { ...prev }
      delete next[provider.id]
      return next
    })
    try {
      const res = await api.testProvider(provider.id)
      const status = res.provider?.status
      setTestResults((prev) => ({
        ...prev,
        [provider.id]: {
          ok: status === 'ready',
          text: `测试结果：${providerStatusLabel(status)}${res.provider?.message ? ' · ' + res.provider.message : ''}`,
        },
      }))
      await props.onChanged()
    } catch (err) {
      setTestResults((prev) => ({ ...prev, [provider.id]: { ok: false, text: '测试失败：' + errorMessage(err) } }))
    } finally {
      setTestBusy(null)
    }
  }

  // ---- external collection ----
  const saveExternal = async (): Promise<void> => {
    if (extSave === 'saving') return
    setExtError('')
    const timeoutText = ext.timeoutMs.trim()
    let timeoutMs: number | undefined
    if (timeoutText !== '') {
      const parsed = Number(timeoutText)
      if (!Number.isFinite(parsed) || parsed <= 0) {
        setExtError('超时时间需要是正数（毫秒）。')
        return
      }
      timeoutMs = Math.round(parsed)
    }
    setExtSave('saving')
    try {
      const external: ExternalCollectionConfig = {
        enabled: ext.enabled,
        ...(ext.label.trim() !== '' ? { label: ext.label.trim() } : {}),
        baseUrl: ext.baseUrl.trim(),
        ...(ext.credentialRef.trim() !== '' ? { credentialRef: ext.credentialRef.trim() } : {}),
        ...(timeoutMs !== undefined ? { timeoutMs } : {}),
      }
      await api.updateSettings({ patch: { collection: { external } } })
      setExtDirty(false)
      setExtSave('saved')
      await props.onChanged()
    } catch (err) {
      setExtSave('error')
      setExtError(errorMessage(err))
    }
  }

  // ---- health / cleanup actions ----
  const refreshCollectionHealth = async (): Promise<void> => {
    if (healthBusy) return
    setHealthBusy('collection')
    setHealthNotice(null)
    try {
      await api.refreshHealth('collection')
      setHealthNotice({ tone: 'ok', text: '已重新检测采集能力。' })
      await props.onChanged()
    } catch (err) {
      setHealthNotice({ tone: 'error', text: errorMessage(err) })
    } finally {
      setHealthBusy(null)
    }
  }

  const refreshAllHealth = async (): Promise<void> => {
    if (healthBusy) return
    setHealthBusy('all')
    setHealthNotice(null)
    try {
      await api.refreshHealth('all')
      setHealthNotice({ tone: 'ok', text: '已重新检查运行环境。' })
      await props.onChanged()
    } catch (err) {
      setHealthNotice({ tone: 'error', text: errorMessage(err) })
    } finally {
      setHealthBusy(null)
    }
  }

  const cleanupTemp = async (): Promise<void> => {
    if (cleanupBusy) return
    setCleanupBusy(true)
    setCleanupNotice(null)
    try {
      const res = await api.cleanupTemp()
      const left = res.maintenance?.leftoverCount ?? 0
      setCleanupNotice({
        tone: 'ok',
        text: left > 0 ? `已清理可删除的临时媒体，仍有 ${left} 项待处理。` : '已清理临时媒体，没有遗留文件。',
      })
      await props.onChanged()
    } catch (err) {
      setCleanupNotice({ tone: 'error', text: errorMessage(err) })
    } finally {
      setCleanupBusy(false)
    }
  }

  // ---- models actions ----
  const saveModelSettings = async (
    nextAuto: boolean,
    nextPresentation: boolean,
    nextModel: SuggestionModelSetting,
    nextAutoTag: boolean = settings.autoTag !== false,
  ): Promise<void> => {
    if (modelSave === 'saving') return
    setModelSave('saving')
    setModelError('')
    try {
      const patch: { autoSuggest: boolean; autoTag: boolean; autoPresentation: boolean; suggestionModel: SuggestionModelSetting } = {
        autoSuggest: nextAuto,
        autoTag: nextAutoTag,
        autoPresentation: nextPresentation,
        suggestionModel: nextModel,
      }
      await api.updateSettings({ patch })
      setModelSave('saved')
      await props.onChanged()
    } catch (err) {
      setModelSave('error')
      setModelError(errorMessage(err))
    }
  }

  const currentModel = settings.suggestionModel ?? { mode: 'follow-default' as const }
  const autoPresentation = settings.autoPresentation !== false
  const autoTag = settings.autoTag !== false
  const modelOptions = models?.options ?? []
  const modelFailures = models?.failures ?? []
  let modelSelectValue = 'follow-default'
  if (currentModel.mode === 'custom') {
    const index = modelOptions.findIndex((option) => sameModel(option, currentModel))
    modelSelectValue = index >= 0 ? `opt:${index}` : 'opt:custom'
  }
  const customMissing = modelSelectValue === 'opt:custom'
  const onModelSelect = (value: string): void => {
    let next: SuggestionModelSetting
    if (value === 'follow-default') next = { mode: 'follow-default' }
    else if (value.startsWith('opt:')) {
      const index = Number(value.slice(4))
      const option = modelOptions[index]
      if (!option) return
      next = {
        mode: 'custom',
        provider: option.provider,
        model: option.model,
        ...(option.reasoningEffort ? { reasoningEffort: option.reasoningEffort } : {}),
      }
    } else return
    void saveModelSettings(settings.autoSuggest === true, autoPresentation, next, autoTag)
  }

  // ---- health summary ----
  const transcriptionHealth = health?.transcription ?? []
  const enabledProviders = (settings.transcription?.providers ?? []).filter((provider) => provider.enabled)
  let transcriptionSummary = '未配置'
  {
    const ready = transcriptionHealth.find((p) => p.status === 'ready')
    if (ready) transcriptionSummary = `${ready.label} 可用`
    else if (enabledProviders.length === 0) transcriptionSummary = '未配置'
    else {
      const configured = transcriptionHealth.find((p) => p.configured || p.status !== 'unconfigured')
      if (configured) transcriptionSummary = `${configured.label} ${providerStatusLabel(configured.status)}`
      else transcriptionSummary = '未配置'
    }
  }
  let tempSummary = '尚未清理'
  if ((maintenance?.lastCleanupError ?? '') !== '') tempSummary = '上次清理出错，待重试'
  else if ((maintenance?.leftoverCount ?? 0) > 0) tempSummary = `有 ${maintenance.leftoverCount} 项遗留待清理`
  else if (maintenance?.lastCleanupAt) tempSummary = `上次清理正常（${formatDateTimeShort(maintenance.lastCleanupAt)}）`
  let suggestionSummary: string
  if (settings.autoSuggest !== true) suggestionSummary = '已关闭自动归类'
  else if (currentModel.mode === 'custom') suggestionSummary = modelLabelOf(modelOptions.find((o) => sameModel(o, currentModel)), currentModel)
  else suggestionSummary = `跟随 DSH 默认模型${models?.defaultLabel ? `（${models.defaultLabel}）` : ''}`
  let presentationSummary: string
  if (!autoPresentation) presentationSummary = '已关闭自动提炼'
  else if (currentModel.mode === 'custom') presentationSummary = modelLabelOf(modelOptions.find((o) => sameModel(o, currentModel)), currentModel)
  else presentationSummary = `跟随 DSH 默认模型${models?.defaultLabel ? `（${models.defaultLabel}）` : ''}`

  const summaryLines: { key: string; value: string }[] = [
    { key: '抖音采集：', value: builtinDouyinLabel(health?.builtinDouyin?.status) },
    { key: '语音转写：', value: transcriptionSummary },
    { key: '自动归类：', value: suggestionSummary },
    { key: 'AI 标签：', value: autoTag ? '文字稿就绪后自动整理' : '已关闭自动整理' },
    { key: '标题提炼：', value: presentationSummary },
    { key: '临时媒体：', value: tempSummary },
  ]

  // -------------------------------------------------------------------------
  // Group renderers
  // -------------------------------------------------------------------------

  const renderCapabilities = (channelLabel: string, lines: CapabilityLine[]): React.ReactElement => (
    <ul className="mcb-cap-list" aria-label={channelLabel + ' 能力清单'}>
      {lines.map((line) => (
        <li className="mcb-cap" key={line.id}>
          <span className="mcb-cap-label">{line.label}</span>
          <span className="mcb-chip" data-tone={capabilityTone(line.state)}>
            {capabilityStateLabel(line.state)}
          </span>
          <span className="mcb-hint-text">
            {line.providerLabel || '当前不可用'}
            {line.reason ? ` · ${line.reason}` : ''}
          </span>
        </li>
      ))}
    </ul>
  )

  const renderCollection = (): React.ReactElement => {
    const builtin = health?.builtinDouyin ?? { status: 'unchecked', message: '' }
    const builtinTone = builtin.status === 'ok' ? 'ok' : builtin.status === 'degraded' ? 'warn' : 'muted'
    return (
      <React.Fragment>
        <section className="mcb-card-block" aria-label="内置采集">
          <div className="mcb-block-head">
            <h3>抖音 · 内置采集</h3>
            <span className="mcb-chip" data-tone={builtinTone}>
              {builtin.status === 'ok' ? '可用' : builtin.status === 'degraded' ? '部分能力可用' : '未检查'}
            </span>
          </div>
          <p className="mcb-hint-text">
            通过分享页解析读取链接内容，不是抖音官方开放接口，也不需要登录。解析结果取决于平台页面结构；失效时链接仍可先保存，稍后再补。
          </p>
          <div className="mcb-kv">
            <span>状态：{builtin.message || (builtin.status === 'ok' ? '内置链路可用' : builtin.status === 'degraded' ? '内置链路失效，可在下方配置备用采集服务' : '尚未检查')}</span>
            {builtin.lastCheckedAt ? <span>上次检测：{formatDateTimeShort(builtin.lastCheckedAt)}</span> : null}
            <button
              type="button"
              className="mcb-btn mcb-btn-sm"
              disabled={healthBusy !== null}
              onClick={() => void refreshCollectionHealth()}
            >
              <IconRefresh size={13} /> {healthBusy === 'collection' ? '检测中…' : '重新检测'}
            </button>
          </div>
          {healthNotice ? (
            <p className={healthNotice.tone === 'error' ? 'mcb-error-text' : 'mcb-hint-text'} role="status">
              {healthNotice.text}
            </p>
          ) : null}
          {(snapshot.capabilities ?? []).length === 0 ? (
            <p className="mcb-hint-text">还没有渠道能力信息，可以点「重新检测」获取。能力不可用时页面会如实说明，不显示假的列表或 0 条评论。</p>
          ) : (
            (snapshot.capabilities ?? []).map((channel) => (
              <div key={channel.platform} className="mcb-field">
                <span className="mcb-field-label">
                  能力清单 · {channel.label}（{channel.providerLabel}）
                </span>
                {renderCapabilities(channel.label, channel.lines ?? [])}
              </div>
            ))
          )}
        </section>

        <section className="mcb-card-block" aria-label="语音转写服务">
          <div className="mcb-block-head">
            <h3>语音转写</h3>
            <div className="mcb-actions">
              <button type="button" className="mcb-btn mcb-btn-sm" onClick={addCustomProvider} disabled={providersSave === 'saving'}>
                + 添加自定义转写服务
              </button>
              <button
                type="button"
                className="mcb-btn mcb-btn-primary mcb-btn-sm"
                onClick={() => void saveProviders()}
                disabled={!providersDirty || providersSave === 'saving'}
              >
                {providersSave === 'saving' ? '保存中…' : '保存服务配置'}
              </button>
            </div>
          </div>
          <p className="mcb-hint-text">
            按列表顺序作为主用 / 备用：主用失败时会自动尝试下一个已启用的服务。音频只会发送给实际使用的转写服务。密钥由 DSH 凭据机制保存，这里只显示引用名，永远不回显密钥内容。引用名须以 {CREDENTIAL_PREFIX} 开头，只能包含字母、数字和下划线。
          </p>
          {providersSave === 'saved' && !providersDirty ? <p className="mcb-ok-text">服务配置已保存。</p> : null}
          {providersSave === 'error' ? (
            <p className="mcb-error-text" role="alert">
              保存失败：{providersError}
            </p>
          ) : null}
          {providers.length === 0 ? (
            <p className="mcb-hint-text">还没有配置转写服务。文字稿暂不可用；可以添加一个自定义 OpenAI 兼容转写服务，或先手动归类与写笔记。</p>
          ) : null}
          {providers.map((provider, index) => {
            const healthStatus = transcriptionHealth.find((item) => item.id === provider.id)
            const status = healthStatus?.status ?? (provider.enabled ? 'unchecked' : 'unconfigured')
            const result = testResults[provider.id]
            const secretValue = secretInputs[provider.id] ?? ''
            const noticeKey = provider.id
            const isCustom = provider.kind === 'openai-compatible'
            return (
              <div className="mcb-provider" key={provider.id} data-testid="provider-row">
                <div className="mcb-provider-head">
                  <span className="mcb-prio-badge">{index === 0 ? '主用' : `备用 ${index + 1}`}</span>
                  <strong style={{ fontSize: 13 }}>{provider.label || '未命名转写服务'}</strong>
                  <span className="mcb-chip" data-tone={providerStatusTone(status)}>
                    {providerStatusLabel(status)}
                  </span>
                  {provider.enabled ? <span className="mcb-chip" data-tone="ok">已启用</span> : <span className="mcb-chip">未启用</span>}
                  {healthStatus ? (
                    <span className="mcb-hint-text" style={{ marginLeft: 'auto' }}>
                      {healthStatus.kind === 'siliconflow'
                        ? '硅基流动'
                        : healthStatus.kind === 'tencent-asr'
                          ? '腾讯云'
                          : isCustom
                            ? 'OpenAI 兼容'
                            : healthStatus.kind}
                      {typeof healthStatus.credentialResolvable === 'boolean'
                        ? healthStatus.credentialResolvable
                          ? ' · 凭据可解析'
                          : ' · 凭据不可解析'
                        : ''}
                    </span>
                  ) : null}
                  <label className="mcb-checklabel" style={{ marginLeft: 'auto' }}>
                    <input
                      type="checkbox"
                      checked={provider.enabled === true}
                      onChange={(event) => patchProvider(index, { enabled: event.target.checked })}
                      disabled={providersSave === 'saving'}
                    />
                    启用
                  </label>
                  <button
                    type="button"
                    className="mcb-iconbtn"
                    aria-label={`上移 ${provider.label || provider.id}`}
                    title="上移（提高优先级）"
                    disabled={index === 0 || providersSave === 'saving'}
                    onClick={() => moveProvider(index, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="mcb-iconbtn"
                    aria-label={`下移 ${provider.label || provider.id}`}
                    title="下移（降低优先级）"
                    disabled={index === providers.length - 1 || providersSave === 'saving'}
                    onClick={() => moveProvider(index, 1)}
                  >
                    ↓
                  </button>
                  {isCustom ? (
                    <button
                      type="button"
                      className="mcb-textbtn"
                      data-tone="danger"
                      onClick={() => removeProvider(index)}
                      disabled={providersSave === 'saving'}
                    >
                      移除
                    </button>
                  ) : null}
                </div>
                <div className="mcb-provider-grid">
                  <label className="mcb-field">
                    <span className="mcb-field-label">服务名称</span>
                    <input
                      className="mcb-input"
                      value={provider.label}
                      onChange={(event) => patchProvider(index, { label: event.target.value })}
                      disabled={providersSave === 'saving'}
                    />
                  </label>
                  {provider.kind === 'tencent-asr' ? (
                    <>
                      <label className="mcb-field">
                        <span className="mcb-field-label">识别引擎（仅免费通用引擎）</span>
                        <select
                          className="mcb-input"
                          value={provider.model}
                          onChange={(event) => patchProvider(index, { model: event.target.value })}
                          disabled={providersSave === 'saving'}
                          aria-label="腾讯云识别引擎"
                        >
                          {TENCENT_TRANSCRIPTION_ENGINES.map((engine) => (
                            <option key={engine} value={engine}>
                              {engine === '16k_zh' ? '16k_zh · 中文普通话通用（推荐）' : '16k_zh-PY · 中英粤混合'}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="mcb-field">
                        <span className="mcb-field-label">凭据引用名（非密钥本身）</span>
                        <input
                          className="mcb-input"
                          value={provider.credentialRef}
                          onChange={(event) => patchProvider(index, { credentialRef: event.target.value })}
                          placeholder={`${CREDENTIAL_PREFIX}TENCENT_ASR`}
                          disabled={providersSave === 'saving'}
                        />
                      </label>
                    </>
                  ) : (
                    <>
                      <label className="mcb-field">
                        <span className="mcb-field-label">服务地址 baseUrl</span>
                        <input
                          className="mcb-input"
                          value={provider.baseUrl}
                          onChange={(event) => patchProvider(index, { baseUrl: event.target.value })}
                          placeholder={
                            provider.kind === 'siliconflow'
                              ? 'https://api.siliconflow.cn/v1/audio/transcriptions'
                              : 'https://…/v1/audio/transcriptions'
                          }
                          disabled={providersSave === 'saving'}
                        />
                      </label>
                      <label className="mcb-field">
                        <span className="mcb-field-label">模型 model</span>
                        <input
                          className="mcb-input"
                          value={provider.model}
                          onChange={(event) => patchProvider(index, { model: event.target.value })}
                          disabled={providersSave === 'saving'}
                        />
                      </label>
                      <label className="mcb-field">
                        <span className="mcb-field-label">语言 language（可选）</span>
                        <input
                          className="mcb-input"
                          value={provider.language ?? ''}
                          onChange={(event) => patchProvider(index, { language: event.target.value })}
                          placeholder="例如 zh"
                          disabled={providersSave === 'saving'}
                        />
                      </label>
                      <label className="mcb-field">
                        <span className="mcb-field-label">凭据引用名（非密钥本身）</span>
                        <input
                          className="mcb-input"
                          value={provider.credentialRef}
                          onChange={(event) => patchProvider(index, { credentialRef: event.target.value })}
                          placeholder={`${CREDENTIAL_PREFIX}SILICONFLOW`}
                          disabled={providersSave === 'saving'}
                        />
                      </label>
                    </>
                  )}
                </div>
                {provider.kind === 'tencent-asr' ? (
                  <p className="mcb-hint-text">
                    自动热词已内置：无需填写任何热词，系统会根据本条标题、话题、作者、历史内容自动生成并随每次识别下发。只使用有每月免费额度的通用引擎（腾讯云录音文件识别通用类每月约 10
                    小时免费，实际以腾讯云控制台为准；后付费需保持关闭）。
                  </p>
                ) : null}
                <div className="mcb-provider-actions">
                  {provider.kind === 'tencent-asr' ? (
                    <>
                      <input
                        type="password"
                        className="mcb-input"
                        style={{ flex: '1 1 160px', maxWidth: 220 }}
                        autoComplete="new-password"
                        value={tencentSecretInputs[provider.id]?.secretId ?? ''}
                        onChange={(event) =>
                          setTencentSecretInputs((prev) => ({
                            ...prev,
                            [provider.id]: {
                              secretId: event.target.value,
                              secretKey: prev[provider.id]?.secretKey ?? '',
                            },
                          }))
                        }
                        placeholder="SecretId（保存后不再显示）"
                        aria-label={`为 ${provider.label || provider.id} 设置腾讯云 SecretId`}
                        disabled={credentialBusy !== null}
                      />
                      <input
                        type="password"
                        className="mcb-input"
                        style={{ flex: '1 1 160px', maxWidth: 220 }}
                        autoComplete="new-password"
                        value={tencentSecretInputs[provider.id]?.secretKey ?? ''}
                        onChange={(event) =>
                          setTencentSecretInputs((prev) => ({
                            ...prev,
                            [provider.id]: {
                              secretId: prev[provider.id]?.secretId ?? '',
                              secretKey: event.target.value,
                            },
                          }))
                        }
                        placeholder="SecretKey（保存后不再显示）"
                        aria-label={`为 ${provider.label || provider.id} 设置腾讯云 SecretKey`}
                        disabled={credentialBusy !== null}
                      />
                      <button
                        type="button"
                        className="mcb-btn mcb-btn-sm"
                        disabled={
                          credentialBusy !== null ||
                          (tencentSecretInputs[provider.id]?.secretId ?? '').trim() === '' ||
                          (tencentSecretInputs[provider.id]?.secretKey ?? '').trim() === ''
                        }
                        onClick={() => void saveTencentSecret(provider)}
                      >
                        {credentialBusy === provider.id + ':set' ? '保存中…' : '保存腾讯云密钥'}
                      </button>
                    </>
                  ) : (
                    <>
                      <input
                        type="password"
                        className="mcb-input"
                        style={{ flex: '1 1 180px', maxWidth: 260 }}
                        autoComplete="new-password"
                        value={secretValue}
                        onChange={(event) => setSecretInputs((prev) => ({ ...prev, [provider.id]: event.target.value }))}
                        placeholder="输入新的密钥（保存后不再显示）"
                        aria-label={`为 ${provider.label || provider.id} 设置新密钥`}
                        disabled={credentialBusy !== null}
                      />
                      <button
                        type="button"
                        className="mcb-btn mcb-btn-sm"
                        disabled={credentialBusy !== null || secretValue.trim() === ''}
                        onClick={() => void saveSecret(provider)}
                      >
                        {credentialBusy === provider.id + ':set' ? '保存中…' : '保存密钥'}
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className="mcb-btn mcb-btn-sm"
                    disabled={credentialBusy !== null}
                    onClick={() => void clearSecret(provider)}
                  >
                    {credentialBusy === provider.id + ':clear' ? '清除中…' : '清除密钥'}
                  </button>
                  <button
                    type="button"
                    className="mcb-btn mcb-btn-sm"
                    disabled={testBusy !== null || providersDirty}
                    title={providersDirty ? '请先保存服务配置，再测试' : '测试这条转写服务'}
                    onClick={() => void testProvider(provider)}
                  >
                    {testBusy === provider.id ? '测试中…' : '测试'}
                  </button>
                  <span className="mcb-hint-text">凭据解析：{healthStatus?.credentialRef ?? provider.credentialRef}</span>
                </div>
                {healthStatus?.freeQuotaEstimate ? (
                  <p className="mcb-hint-text" data-testid="tencent-quota-estimate">
                    本月免费额度估算：已用约 {(healthStatus.freeQuotaEstimate.seconds / 3600).toFixed(1)} /{' '}
                    {(healthStatus.freeQuotaEstimate.freeSeconds / 3600).toFixed(0)} 小时（本地估算，实际以腾讯云控制台为准）
                  </p>
                ) : null}
                {providersDirty ? <p className="mcb-hint-text">服务配置有未保存的修改（保存后才能测试）。</p> : null}
                {result ? (
                  <p className={result.ok ? 'mcb-ok-text' : 'mcb-error-text'} role="status" data-testid={'test-result-' + noticeKey}>
                    {result.text}
                  </p>
                ) : null}
                {healthStatus?.message ? <p className="mcb-hint-text">最近检测：{healthStatus.message}</p> : null}
              </div>
            )
          })}
          {credentialNotice ? (
            <p
              className={credentialNotice.tone === 'error' ? 'mcb-error-text' : 'mcb-ok-text'}
              role={credentialNotice.tone === 'error' ? 'alert' : 'status'}
            >
              {credentialNotice.text}
            </p>
          ) : null}
        </section>

        <section className="mcb-card-block" aria-label="外部采集服务">
          <div className="mcb-block-head">
            <h3>外部采集服务（可选）</h3>
            <span className="mcb-chip">{ext.enabled ? '已启用' : '尚未配置'}</span>
          </div>
          <p className="mcb-hint-text">
            内置采集不支持的能力（例如博主主页视频列表、热门评论、平台字幕），只有在外部服务明确声明并由实际返回验证后，才会在界面显示为可用。不要在这里填写未经核实的服务；「已启用」只是保存了配置，不代表能力已通过验证。
          </p>
          <div className="mcb-provider-grid">
            <label className="mcb-checklabel">
              <input
                type="checkbox"
                checked={ext.enabled}
                onChange={(event) => {
                  setExt((prev) => ({ ...prev, enabled: event.target.checked }))
                  setExtDirty(true)
                  setExtSave('idle')
                }}
                disabled={extSave === 'saving'}
              />
              启用外部采集服务
            </label>
            <label className="mcb-field">
              <span className="mcb-field-label">服务名称（可选）</span>
              <input
                className="mcb-input"
                value={ext.label}
                onChange={(event) => {
                  setExt((prev) => ({ ...prev, label: event.target.value }))
                  setExtDirty(true)
                  setExtSave('idle')
                }}
                disabled={extSave === 'saving'}
              />
            </label>
            <label className="mcb-field">
              <span className="mcb-field-label">服务地址 baseUrl</span>
              <input
                className="mcb-input"
                value={ext.baseUrl}
                onChange={(event) => {
                  setExt((prev) => ({ ...prev, baseUrl: event.target.value }))
                  setExtDirty(true)
                  setExtSave('idle')
                }}
                placeholder="https://…"
                disabled={extSave === 'saving'}
              />
            </label>
            <label className="mcb-field">
              <span className="mcb-field-label">凭据引用名（可选）</span>
              <input
                className="mcb-input"
                value={ext.credentialRef}
                onChange={(event) => {
                  setExt((prev) => ({ ...prev, credentialRef: event.target.value }))
                  setExtDirty(true)
                  setExtSave('idle')
                }}
                placeholder={`${CREDENTIAL_PREFIX}CUSTOM`}
                disabled={extSave === 'saving'}
              />
            </label>
            <label className="mcb-field">
              <span className="mcb-field-label">超时时间 timeoutMs（可选）</span>
              <input
                className="mcb-input"
                inputMode="numeric"
                value={ext.timeoutMs}
                onChange={(event) => {
                  setExt((prev) => ({ ...prev, timeoutMs: event.target.value }))
                  setExtDirty(true)
                  setExtSave('idle')
                }}
                placeholder="例如 15000"
                disabled={extSave === 'saving'}
              />
            </label>
          </div>
          <div className="mcb-actions">
            <button
              type="button"
              className="mcb-btn mcb-btn-primary mcb-btn-sm"
              onClick={() => void saveExternal()}
              disabled={!extDirty || extSave === 'saving'}
            >
              {extSave === 'saving' ? '保存中…' : '保存外部采集配置'}
            </button>
            {extSave === 'saved' && !extDirty ? <span className="mcb-ok-text">外部采集配置已保存。</span> : null}
          </div>
          {extError ? (
            <p className="mcb-error-text" role="alert">
              {extError}
            </p>
          ) : null}
        </section>
      </React.Fragment>
    )
  }

  const renderModels = (): React.ReactElement => {
    const auto = settings.autoSuggest === true
    return (
      <React.Fragment>
        <section className="mcb-card-block" aria-label="自动归类">
          <div className="mcb-block-head">
            <h3>自动归类</h3>
            {modelSave === 'saving' ? <span className="mcb-hint-text">保存中…</span> : modelSave === 'saved' ? <span className="mcb-ok-text">已保存</span> : null}
          </div>
          <label className="mcb-checklabel">
            <input
              type="checkbox"
              checked={auto}
              disabled={modelSave === 'saving'}
              onChange={(event) => void saveModelSettings(event.target.checked, autoPresentation, currentModel, autoTag)}
            />
            新内容自动归类
          </label>
          <p className="mcb-hint-text">
            默认根据标题与文字稿让 AI 自动归类：优先复用已有分类，没有合适的就创建一个简短的分类名。完成后仍可在卡片或详情里手动更改；手动选择的分类和「未归类」不会被覆盖。关闭后仍可手动归类。
          </p>
          <label className="mcb-field" style={{ maxWidth: 480 }}>
            <span className="mcb-field-label">智能整理使用的模型</span>
            <select
              className="mcb-select"
              value={modelSelectValue}
              disabled={modelSave === 'saving' || (!auto && !autoPresentation)}
              onChange={(event) => onModelSelect(event.target.value)}
            >
              <option value="follow-default">
                跟随 DSH 默认模型{models?.defaultLabel ? `（${models.defaultLabel}）` : ''}
              </option>
              {modelOptions.map((option, index) => (
                <option key={option.provider + '::' + option.model + '::' + (option.reasoningEffort ?? '') + '::' + index} value={`opt:${index}`}>
                  {modelLabelOf(option)}
                </option>
              ))}
              {customMissing ? (
                <option value="opt:custom">
                  当前设置（目录中未找到）：{modelLabelOf(undefined, currentModel)}
                </option>
              ) : null}
            </select>
          </label>
          <p className="mcb-hint-text">自动归类、AI 内容标签与标题提炼共用这个模型；归类结果可随时手动调整。</p>
          {modelOptions.length === 0 ? (
            <p className="mcb-hint-text">
              暂无可用模型。请在 DSH 的模型设置中配置模型；在那之前可以关闭自动归类，资料库的搜索、阅读、导入和手动归类都不依赖模型。
            </p>
          ) : null}
          {modelFailures.length > 0 ? (
            <div className="mcb-callout" data-tone="warn">
              <span className="mcb-callout-title">部分模型目录读取失败</span>
              <ul className="mcb-bullets">
                {modelFailures.map((failure, index) => (
                  <li key={index}>
                    <strong>{failure.label}</strong>：{failure.message}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {modelSave === 'error' ? (
            <p className="mcb-error-text" role="alert">
              保存失败：{modelError}
            </p>
          ) : null}
        </section>

        <section className="mcb-card-block" aria-label="AI 内容标签">
          <div className="mcb-block-head">
            <h3>AI 内容标签</h3>
            {modelSave === 'saving' ? <span className="mcb-hint-text">保存中…</span> : modelSave === 'saved' ? <span className="mcb-ok-text">已保存</span> : null}
          </div>
          <label className="mcb-checklabel">
            <input
              type="checkbox"
              checked={autoTag}
              disabled={modelSave === 'saving'}
              onChange={(event) => void saveModelSettings(auto, autoPresentation, currentModel, event.target.checked)}
            />
            文字稿就绪后自动整理 AI 标签
          </label>
          <p className="mcb-hint-text">
            每条内容每版文字稿最多调用一次当前模型，整理 0–5 个带证据的内容标签。只会发送原始文案和文字稿，不会发送评论或笔记；话题标签（#）始终在本地提取，不消耗模型。关闭后仍可在详情里手动点「重新生成」，已有标签与你移除过的标签都会保留。
          </p>
        </section>

        <section className="mcb-card-block" aria-label="标题与摘要">
          <div className="mcb-block-head">
            <h3>标题与摘要</h3>
            {modelSave === 'saving' ? <span className="mcb-hint-text">保存中…</span> : modelSave === 'saved' ? <span className="mcb-ok-text">已保存</span> : null}
          </div>
          <label className="mcb-checklabel">
            <input
              type="checkbox"
              checked={autoPresentation}
              disabled={modelSave === 'saving'}
              onChange={(event) => void saveModelSettings(auto, event.target.checked, currentModel, autoTag)}
            />
            长文案自动提炼短标题与摘要
          </label>
          <p className="mcb-hint-text">
            平台原始文案去掉话题标签后超过约 30 字时，在读取视频信息后自动请求一次模型，生成展示用短标题和摘要。摘要只压缩原始文案，不读取文字稿。关闭后仍可在详情里手动点「提炼标题与摘要」；没有可用模型或提炼失败时，会回退到截断的短标题，原文始终完整保留在详情中。
          </p>
        </section>

        <section className="mcb-card-block" aria-label="智能分析">
          <h3>智能分析</h3>
          <p className="mcb-hint-text">智能分析由 DSH 原生对话提供，模型在对话中选择。</p>
          <p className="mcb-hint-text">
            如需更换分析使用的模型、推理强度或配置模型服务，请在 DSH 的模型设置中调整。收藏看板不会另选分析模型，也没有系统提示词、角色设定或固定分析模板。
          </p>
        </section>
      </React.Fragment>
    )
  }

  const renderData = (): React.ReactElement => {
    const lastCleanup = maintenance?.lastCleanupAt ?? health?.lastCleanupAt
    const leftover = maintenance?.leftoverCount ?? health?.leftoverCount ?? 0
    const dir = snapshot.dataDir || '（未知数据目录）'
    const boundWorkspace = settings.conversationWorkspace
    return (
      <React.Fragment>
        <section className="mcb-card-block" aria-label="对话工作目录">
          <div className="mcb-block-head">
            <h3>对话工作目录</h3>
            {workspaceBusy ? <span className="mcb-hint-text">保存中…</span> : null}
          </div>
          <p className="mcb-hint-text">
            绑定一个本机目录后，从收藏或收藏范围新建 DSH 分析对话时，会在这个目录的「收藏看板」命名空间内按来源和分类创建对应子目录，并在该工作目录里建立会话。只影响之后新建的对话；已有对话、DSH 工作区和文件不会移动或删除。
          </p>
          <div className="mcb-kv">
            <span>当前绑定：</span>
            <code className="mcb-code">{boundWorkspace?.root ?? '未绑定'}</code>
            {boundWorkspace ? (
              <button
                type="button"
                className="mcb-textbtn"
                onClick={() => void copyKey('conversationRoot', boundWorkspace.root)}
              >
                <IconCopy size={12} /> {copiedKey === 'conversationRoot' ? '已复制' : '复制路径'}
              </button>
            ) : null}
          </div>
          <label className="mcb-field">
            <span className="mcb-field-label">目录绝对路径</span>
            <input
              className="mcb-input"
              aria-label="对话工作目录路径"
              value={workspaceDraft}
              disabled={workspaceBusy}
              onChange={(event) => setWorkspaceDraft(event.target.value)}
              placeholder="/Users/你/收藏对话"
            />
          </label>
          <div className="mcb-actions">
            {props.pickDirectory ? (
              <button
                type="button"
                className="mcb-btn mcb-btn-sm"
                disabled={workspaceBusy}
                onClick={() => void chooseWorkspaceRoot()}
              >
                选择目录…
              </button>
            ) : null}
            <button
              type="button"
              className="mcb-btn mcb-btn-sm mcb-btn-primary"
              disabled={workspaceBusy}
              onClick={() => void bindWorkspaceRoot()}
            >
              绑定此目录
            </button>
            {boundWorkspace ? (
              <button
                type="button"
                className="mcb-btn mcb-btn-sm"
                disabled={workspaceBusy}
                onClick={() => void clearWorkspaceRoot()}
              >
                解除绑定
              </button>
            ) : null}
          </div>
          <p className="mcb-hint-text">
            用到的结构目录会登记为 DSH 工作区；同一「渠道 + 博主 + 分类」的收藏共享一个目录。博主或分类改名不会自动搬目录。未绑定时仍可按 DSH 默认方式分析。
          </p>
          {workspaceNotice ? (
            <p
              className={workspaceNotice.tone === 'error' ? 'mcb-error-text' : 'mcb-ok-text'}
              role={workspaceNotice.tone === 'error' ? 'alert' : 'status'}
            >
              {workspaceNotice.text}
            </p>
          ) : null}
        </section>

        <section className="mcb-card-block" aria-label="数据存储">
          <h3>本机资料库</h3>
          <p className="mcb-hint-text">资料库只保存文字稿、评论快照与笔记，不保存视频或音频。全部数据保存在本机 DSH 数据目录内，按来源分目录存放，不做跨设备同步。</p>
          <div className="mcb-kv">
            <span>数据目录：</span>
            <code className="mcb-code">{dir}</code>
            <button type="button" className="mcb-textbtn" onClick={() => void copyKey('datadir', dir)}>
              <IconCopy size={12} /> {copiedKey === 'datadir' ? '已复制' : '复制路径'}
            </button>
          </div>
        </section>

        <section className="mcb-card-block" aria-label="临时媒体">
          <div className="mcb-block-head">
            <h3>临时媒体</h3>
            <button type="button" className="mcb-btn mcb-btn-sm" disabled={cleanupBusy} onClick={() => void cleanupTemp()}>
              {cleanupBusy ? '清理中…' : '立即清理'}
            </button>
          </div>
          <p className="mcb-hint-text">
            语音转写需要临时下载视频、抽取音频，这些只是处理材料，不是收藏文件：成功、取消或失败后都会删除，插件下次启动也会清理遗留。临时目录可写状态：{health?.tempDir?.status === 'ok' ? '正常' : health?.tempDir?.status === 'error' ? '不可写' : '未知'}
            {health?.tempDir?.path ? `（${health.tempDir.path}）` : ''}
          </p>
          <div className="mcb-kv">
            <span>上次清理：{lastCleanup ? formatDateTimeShort(lastCleanup) : '尚未清理'}</span>
            <span>遗留数量：{leftover} 项</span>
            {maintenance?.lastCleanupError ? <span className="mcb-error-text">上次清理出错：{maintenance.lastCleanupError}</span> : null}
          </div>
          {cleanupNotice ? (
            <p className={cleanupNotice.tone === 'error' ? 'mcb-error-text' : 'mcb-hint-text'} role="status">
              {cleanupNotice.text}
            </p>
          ) : null}
        </section>

        <section className="mcb-card-block" aria-label="删除与清理的后果">
          <h3>不同操作分别会发生什么</h3>
          <ul className="mcb-bullets">
            <li>
              <strong>删除收藏</strong>：删除本机保存的这条收藏、文字稿、评论快照、分类记录与笔记，并移除它与分析对话的关联；不会删除 DSH 中的会话记录，也不会删除原始视频。删除后不可恢复。
            </li>
            <li>
              <strong>删除分类</strong>：不会删除任何收藏；分类下的条目会按你的选择移到另一个分类或移回「未归类」。
            </li>
            <li>
              <strong>移除转写服务 / 停用外部采集服务</strong>：只影响之后的访问与处理，不会删除已经收藏的条目、文字稿、评论快照与笔记。
            </li>
            <li>
              <strong>立即清理临时媒体</strong>：只删除下载的视频、音频等处理中间文件，不影响收藏、文字稿、评论与笔记。
            </li>
          </ul>
        </section>
      </React.Fragment>
    )
  }

  const healthActionButton = (item: HealthCheckItem): React.ReactNode => {
    const action: NextAction | undefined = item.action
    if (!action || action === 'none') return null
    if (action === 'retry') {
      return (
        <button type="button" className="mcb-btn mcb-btn-sm" disabled={healthBusy !== null} onClick={() => void refreshAllHealth()}>
          {healthBusy === 'all' ? '检查中…' : '重新检查'}
        </button>
      )
    }
    if (action === 'open-dsh-models') {
      return <span className="mcb-hint-text">请在 DSH 的模型设置中配置或切换模型。</span>
    }
    if (action === 'add-content') {
      return props.onAddContent ? (
        <button type="button" className="mcb-btn mcb-btn-sm" onClick={() => props.onAddContent?.()}>
          去添加内容
        </button>
      ) : null
    }
    const target = nextActionToSettings(action)
    if (target) {
      return (
        <button type="button" className="mcb-btn mcb-btn-sm" onClick={() => setGroup(target)}>
          {action === 'settings-models' ? '去模型设置' : action === 'settings-collection' || action === 'settings-transcription' ? '去采集与转写' : '去检查运行环境'}
        </button>
      )
    }
    return null
  }

  const renderEnvironment = (): React.ReactElement => {
    const items = health?.items ?? []
    const ffmpegStatus = health?.ffmpeg?.status
    return (
      <React.Fragment>
        <section className="mcb-card-block" aria-label="运行环境自检">
          <div className="mcb-block-head">
            <h3>运行环境自检</h3>
            <button type="button" className="mcb-btn mcb-btn-sm" disabled={healthBusy !== null} onClick={() => void refreshAllHealth()}>
              <IconRefresh size={13} /> {healthBusy === 'all' ? '检查中…' : '重新检查全部'}
            </button>
          </div>
          <p className="mcb-hint-text">
            {health?.checkedAt ? `上次检查：${formatDateTimeShort(health.checkedAt)}。` : '还没有检查记录。'}
            安装系统依赖只提供指引，不会自动执行任何命令。
          </p>
          {healthNotice ? (
            <p className={healthNotice.tone === 'error' ? 'mcb-error-text' : 'mcb-hint-text'} role="status">
              {healthNotice.text}
            </p>
          ) : null}
          {items.length === 0 ? (
            <p className="mcb-hint-text">还没有自检项目。点「重新检查全部」获取运行环境状态。</p>
          ) : (
            <ul className="mcb-healthitems">
              {items.map((item) => (
                <li className="mcb-healthitem" key={item.id}>
                  <div className="mcb-healthitem-main">
                    <span className="mcb-healthitem-label">
                      {item.label}{' '}
                      <span className="mcb-chip" data-tone={healthItemTone(item.status)}>
                        {healthItemLabel(item.status)}
                      </span>
                    </span>
                    <span className="mcb-healthitem-msg">{item.message}</span>
                    {item.command ? (
                      <span className="mcb-kv">
                        <code className="mcb-code">{item.command}</code>
                        <button type="button" className="mcb-textbtn" onClick={() => void copyKey('cmd:' + item.id, item.command ?? '')}>
                          {copiedKey === 'cmd:' + item.id ? '已复制' : '复制命令'}
                        </button>
                      </span>
                    ) : null}
                  </div>
                  {healthActionButton(item)}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="mcb-card-block" aria-label="依赖状态">
          <h3>关键依赖</h3>
          <ul className="mcb-cap-list">
            <li className="mcb-cap">
              <span className="mcb-cap-label">ffmpeg</span>
              <span className="mcb-chip" data-tone={ffmpegStatus === 'ok' ? 'ok' : ffmpegStatus === 'missing' || ffmpegStatus === 'broken' ? 'warn' : 'muted'}>
                {ffmpegStatus === 'ok'
                  ? `可用${health?.ffmpeg?.version ? `（${health.ffmpeg.version}）` : ''}`
                  : ffmpegStatus === 'broken'
                    ? '无法运行'
                    : ffmpegStatus === 'missing'
                      ? '缺失'
                      : '未检查'}
              </span>
              <span className="mcb-hint-text">用于从临时媒体中抽取音频以进行语音转写。</span>
            </li>
            <li className="mcb-cap">
              <span className="mcb-cap-label">临时目录</span>
              <span className="mcb-chip" data-tone={health?.tempDir?.status === 'ok' ? 'ok' : 'warn'}>
                {health?.tempDir?.status === 'ok' ? '可写' : health?.tempDir?.status === 'error' ? '不可写' : '未知'}
              </span>
              <span className="mcb-hint-text">{health?.tempDir?.path || '路径未知'}</span>
            </li>
            <li className="mcb-cap">
              <span className="mcb-cap-label">模型（自动归类 / 标题提炼）</span>
              <span className="mcb-chip" data-tone={health?.model?.status === 'ready' ? 'ok' : 'muted'}>
                {health?.model?.status === 'ready' ? '可用' : '未就绪'}
              </span>
              <span className="mcb-hint-text">{health?.model?.label || health?.model?.defaultLabel || '没有可用的 DSH 模型；不影响收藏、阅读与手动归类。'}</span>
            </li>
          </ul>
        </section>
      </React.Fragment>
    )
  }

  const activeGroupIndex = Math.max(0, GROUPS.findIndex((entry) => entry.id === group))
  const activeGroup = GROUPS[activeGroupIndex]

  return (
    <div className="mcb-settings">
      <div className="mcb-settings-head">
        <div className="mcb-settings-headmain">
          <button type="button" className="mcb-btn mcb-btn-ghost mcb-btn-sm mcb-settings-back" onClick={props.onBack}>
            <IconArrowLeft size={15} /> 返回看板
          </button>
          <span className="mcb-settings-divider" aria-hidden="true" />
          <span className="mcb-settings-mark" aria-hidden="true">
            <IconCardBookmark size={18} />
          </span>
          <div className="mcb-settings-heading">
            <h1 className="mcb-settings-title">设置</h1>
            <span className="mcb-settings-eyebrow">SETTINGS  /  MEDIA COLLECTION BOARD</span>
          </div>
        </div>
        <span className="mcb-hint-text mcb-settings-headhint">
          能力、模型与数据都保存在本机 DSH 配置中
        </span>
      </div>
      <div className="mcb-settings-body">
        <nav className="mcb-settings-nav" aria-label="设置分组">
          {GROUPS.map((entry) => (
            <button
              key={entry.id}
              type="button"
              className="mcb-settings-navbtn"
              aria-label={entry.label}
              aria-current={group === entry.id ? 'true' : undefined}
              onClick={() => setGroup(entry.id)}
            >
              <span className="mcb-settings-navlabel">{entry.label}</span>
              <span className="mcb-settings-navsub">{entry.sub}</span>
            </button>
          ))}
        </nav>
        <div className="mcb-settings-main">
          <div className="mcb-settings-inner">
            <div className="mcb-settings-hero">
              <span className="mcb-settings-hero-eyebrow">
                SETTINGS  /  {String(activeGroupIndex + 1).padStart(2, '0')}  {activeGroup.eyebrow}
              </span>
              <h2 className="mcb-settings-hero-title">{activeGroup.label}</h2>
              <p className="mcb-settings-hero-desc">{activeGroup.desc}</p>
            </div>
            <div className="mcb-healthsum" aria-label="健康摘要" data-testid="health-summary">
              {summaryLines.map((line) => (
                <div className="mcb-healthline" key={line.key}>
                  <span className="mcb-healthline-key">{line.key}</span>
                  <span className="mcb-healthline-val">{line.value}</span>
                </div>
              ))}
            </div>
            {group === 'collection' ? renderCollection() : null}
            {group === 'models' ? renderModels() : null}
            {group === 'data' ? renderData() : null}
            {group === 'environment' ? renderEnvironment() : null}
          </div>
        </div>
      </div>
    </div>
  )
}
