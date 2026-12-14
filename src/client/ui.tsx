/**
 * Shared UI primitives: accessible modal, global popover menu host, prompt /
 * confirm / theme-chooser dialogs, cover frame, highlighted text, empty state.
 */
import React from 'react'
import type { Theme, ThemeSuggestion } from '../types.js'
import type { CollectionApi } from './api.js'
import { IconCardBookmark, IconClose } from './icons.js'
import { errorMessage, segmentByQuery, suggestionView, themeSort } from './logic.js'

// ---------------------------------------------------------------------------
// Highlighted text
// ---------------------------------------------------------------------------

export function HighlightedText({ text, query }: { text: string; query: string }): React.ReactElement {
  const segments = segmentByQuery(text ?? '', query ?? '')
  if (segments.length === 0) return <React.Fragment>{text}</React.Fragment>
  return (
    <React.Fragment>
      {segments.map((segment, index) =>
        segment.match ? <mark key={index}>{segment.text}</mark> : <React.Fragment key={index}>{segment.text}</React.Fragment>,
      )}
    </React.Fragment>
  )
}

// ---------------------------------------------------------------------------
// Cover frame
// ---------------------------------------------------------------------------

export function Cover({ url, size = 22 }: { url?: string; size?: number }): React.ReactElement {
  const [failed, setFailed] = React.useState(false)
  React.useEffect(() => {
    setFailed(false)
  }, [url])
  if (url && !failed) {
    return (
      <div className="mcb-cover">
        <img src={url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      </div>
    )
  }
  return (
    <div className="mcb-cover" aria-hidden="true">
      <IconCardBookmark size={size} />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Global menulayer (popover menus rendered at the page root so transforms /
// scroll containers never clip them; no react-dom portal needed)
// ---------------------------------------------------------------------------

export interface MenuItemDef {
  key: string
  label: React.ReactNode
  onSelect: () => void
  disabled?: boolean
  danger?: boolean
  separatorBefore?: boolean
}

interface MenuRequest {
  items: MenuItemDef[]
  top: number
  left: number
  label: string
}

let activeMenu: MenuRequest | null = null
const menuListeners = new Set<() => void>()

function emitMenu(): void {
  for (const listener of [...menuListeners]) {
    try {
      listener()
    } catch {
      // ignore broken listeners
    }
  }
}

export function openMenu(request: MenuRequest): void {
  activeMenu = request
  emitMenu()
}

export function closeMenu(): void {
  if (activeMenu !== null) {
    activeMenu = null
    emitMenu()
  }
}

/** Open the global menu anchored to the clicked element. */
export function menuFromEvent(event: React.MouseEvent<HTMLElement>, label: string, items: MenuItemDef[], width = 190): void {
  event.stopPropagation()
  event.preventDefault()
  const rect = event.currentTarget.getBoundingClientRect()
  const viewWidth = typeof window !== 'undefined' ? window.innerWidth : 1024
  const viewHeight = typeof window !== 'undefined' ? window.innerHeight : 768
  const left = Math.max(8, Math.min(rect.right - width, viewWidth - width - 8))
  const estimatedHeight = items.length * 32 + 16
  let top = rect.bottom + 4
  if (top + estimatedHeight > viewHeight - 8) top = Math.max(8, rect.top - estimatedHeight - 4)
  openMenu({ items, label, top, left: Math.max(8, left) })
}

export function MenuTrigger(props: {
  label: React.ReactNode
  menuLabel: string
  items: MenuItemDef[]
  className?: string
  title?: string
  ariaLabel?: string
  width?: number
}): React.ReactElement {
  return (
    <button
      type="button"
      className={props.className ?? 'mcb-iconbtn'}
      aria-label={props.ariaLabel ?? props.menuLabel}
      title={props.title ?? props.menuLabel}
      aria-haspopup="menu"
      onClick={(event) => menuFromEvent(event, props.menuLabel, props.items, props.width)}
    >
      {props.label}
    </button>
  )
}

export function MenuHost(): React.ReactElement | null {
  const [request, setRequest] = React.useState<MenuRequest | null>(activeMenu)
  const menuRef = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    const listener = (): void => setRequest(activeMenu)
    menuListeners.add(listener)
    listener()
    return () => {
      menuListeners.delete(listener)
    }
  }, [])

  React.useEffect(() => {
    if (!request) return
    const onDown = (event: MouseEvent): void => {
      const target = event.target
      if (target instanceof Node && menuRef.current && menuRef.current.contains(target)) return
      closeMenu()
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopImmediatePropagation()
        closeMenu()
      }
    }
    const onResize = (): void => closeMenu()
    document.addEventListener('mousedown', onDown, true)
    document.addEventListener('keydown', onKey, true)
    window.addEventListener('resize', onResize)
    try {
      const first = menuRef.current?.querySelector<HTMLButtonElement>('button:not([disabled])')
      first?.focus()
    } catch {
      // ignore
    }
    return () => {
      document.removeEventListener('mousedown', onDown, true)
      document.removeEventListener('keydown', onKey, true)
      window.removeEventListener('resize', onResize)
    }
  }, [request])

  if (!request) return null
  return (
    <div ref={menuRef} className="mcb-menu" role="menu" aria-label={request.label} style={{ top: request.top, left: request.left }}>
      {request.items.map((item) => (
        <React.Fragment key={item.key}>
          {item.separatorBefore ? <div className="mcb-menu-sep" role="separator" /> : null}
          <button
            type="button"
            role="menuitem"
            className="mcb-menu-item"
            data-danger={item.danger ? 'true' : undefined}
            disabled={item.disabled}
            onClick={(event) => {
              event.stopPropagation()
              if (item.disabled) return
              closeMenu()
              item.onSelect()
            }}
          >
            {item.label}
          </button>
        </React.Fragment>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Modal
// ---------------------------------------------------------------------------

export interface ModalProps {
  title: string
  onClose: () => void
  children?: React.ReactNode
  footer?: React.ReactNode
  size?: 'sm' | 'md' | 'lg'
  dismissable?: boolean
}

export function Modal(props: ModalProps): React.ReactElement {
  const dialogRef = React.useRef<HTMLDivElement>(null)
  const onCloseRef = React.useRef(props.onClose)
  onCloseRef.current = props.onClose
  const dismissableRef = React.useRef(props.dismissable !== false)
  dismissableRef.current = props.dismissable !== false

  React.useEffect(() => {
    const previous = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null
    const dialog = dialogRef.current
    if (dialog) {
      let target = dialog.querySelector<HTMLElement>('[data-autofocus]')
      if (!target) {
        const focusables = dialog.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        )
        target = focusables.length > 0 ? focusables[focusables.length - 1] : dialog
      }
      try {
        target?.focus()
      } catch {
        // ignore
      }
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      if (!dismissableRef.current) {
        event.stopPropagation()
        return
      }
      event.preventDefault()
      event.stopPropagation()
      onCloseRef.current()
    }
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('keydown', onKey, true)
      try {
        if (previous && typeof previous.focus === 'function') previous.focus()
      } catch {
        // ignore
      }
    }
  }, [])

  const overlayClose = (event: React.MouseEvent<HTMLDivElement>): void => {
    if (event.target === event.currentTarget && dismissableRef.current) onCloseRef.current()
  }

  return (
    <div className="mcb-overlay" onMouseDown={overlayClose}>
      <div
        className="mcb-modal"
        role="dialog"
        aria-modal="true"
        aria-label={props.title}
        data-size={props.size ?? 'md'}
        ref={dialogRef}
        tabIndex={-1}
      >
        <div className="mcb-modal-head">
          <h2 className="mcb-modal-title">{props.title}</h2>
          {props.dismissable !== false ? (
            <button type="button" className="mcb-iconbtn" aria-label="关闭" title="关闭" onClick={() => onCloseRef.current()}>
              <IconClose />
            </button>
          ) : null}
        </div>
        {props.children}
        {props.footer ? <div className="mcb-modal-foot">{props.footer}</div> : null}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Prompt / confirm dialogs
// ---------------------------------------------------------------------------

export interface PromptDialogProps {
  title: string
  label: string
  initialValue?: string
  placeholder?: string
  confirmText: string
  description?: string
  onCancel: () => void
  /** Resolve to close (parent should unmount); throw / reject to show the error inline. */
  onSubmit: (value: string) => Promise<void> | void
}

export function PromptDialog(props: PromptDialogProps): React.ReactElement {
  const [value, setValue] = React.useState(props.initialValue ?? '')
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')
  const mountedRef = React.useRef(true)
  React.useEffect(() => {
    return () => {
      mountedRef.current = false
    }
  }, [])

  const submit = async (): Promise<void> => {
    if (busy) return
    const trimmed = value.trim()
    if (trimmed === '') {
      setError('请输入名称')
      return
    }
    setBusy(true)
    setError('')
    try {
      await props.onSubmit(trimmed)
    } catch (err) {
      if (mountedRef.current) {
        setError(errorMessage(err))
        setBusy(false)
      }
    }
  }

  return (
    <Modal title={props.title} onClose={props.onCancel} dismissable={!busy} size="sm">
      {props.description ? <p className="mcb-modal-desc">{props.description}</p> : null}
      <label className="mcb-field">
        <span className="mcb-field-label">{props.label}</span>
        <input
          className="mcb-input"
          data-autofocus
          value={value}
          placeholder={props.placeholder}
          disabled={busy}
          onChange={(event) => {
            setValue(event.target.value)
            setError('')
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault()
              void submit()
            }
          }}
        />
      </label>
      {error ? (
        <p className="mcb-error-text" role="alert">
          {error}
        </p>
      ) : null}
      <div className="mcb-modal-foot">
        <button type="button" className="mcb-btn mcb-btn-ghost" onClick={props.onCancel} disabled={busy}>
          取消
        </button>
        <button type="button" className="mcb-btn mcb-btn-primary" onClick={() => void submit()} disabled={busy || value.trim() === ''}>
          {busy ? '保存中…' : props.confirmText}
        </button>
      </div>
    </Modal>
  )
}

export interface ConfirmDialogProps {
  title: string
  children?: React.ReactNode
  confirmText: string
  cancelText?: string
  danger?: boolean
  busy?: boolean
  error?: string
  confirmDisabled?: boolean
  onCancel: () => void
  onConfirm: () => void
}

export function ConfirmDialog(props: ConfirmDialogProps): React.ReactElement {
  const busy = props.busy === true
  return (
    <Modal
      title={props.title}
      onClose={props.onCancel}
      dismissable={!busy}
      size="sm"
      footer={
        <>
          <button type="button" className="mcb-btn mcb-btn-ghost" onClick={props.onCancel} disabled={busy} data-autofocus>
            {props.cancelText ?? '取消'}
          </button>
          <button
            type="button"
            className={props.danger ? 'mcb-btn mcb-btn-danger' : 'mcb-btn mcb-btn-primary'}
            onClick={props.onConfirm}
            disabled={busy || props.confirmDisabled === true}
          >
            {busy ? '处理中…' : props.confirmText}
          </button>
        </>
      }
    >
      {props.children}
      {props.error ? (
        <p className="mcb-error-text" role="alert">
          {props.error}
        </p>
      ) : null}
    </Modal>
  )
}

// ---------------------------------------------------------------------------
// Theme chooser (change an entry's theme; optionally create a new one)
// ---------------------------------------------------------------------------

export interface ThemeChooserDialogProps {
  entryId: string
  entryTitle: string
  creatorId?: string
  creatorName?: string
  currentThemeId: string | null
  themes: Theme[]
  api: CollectionApi
  onClose: () => void
  onChanged: () => void | Promise<void>
  onError?: (message: string) => void
}

type ThemeChoice = { kind: 'theme'; themeId: string } | { kind: 'new' } | { kind: 'unsorted' }

export function ThemeChooserDialog(props: ThemeChooserDialogProps): React.ReactElement {
  const ordered = React.useMemo(() => props.themes.slice().sort(themeSort), [props.themes])
  const [choice, setChoice] = React.useState<ThemeChoice | null>(null)
  const [newName, setNewName] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')
  const mountedRef = React.useRef(true)
  React.useEffect(() => {
    return () => {
      mountedRef.current = false
    }
  }, [])

  const apply = async (): Promise<void> => {
    if (busy) return
    setError('')
    if (!choice) {
      setError('请选择一个主题')
      return
    }
    setBusy(true)
    try {
      let themeId: string | null
      if (choice.kind === 'new') {
        const name = newName.trim()
        if (name === '') {
          setError('请输入新主题名称')
          setBusy(false)
          return
        }
        if (!props.creatorId) {
          setError('这条收藏还没有识别到博主，暂时不能新建主题，可以先移回待整理。')
          setBusy(false)
          return
        }
        const existing = ordered.find((theme) => theme.name.trim().toLowerCase() === name.toLowerCase())
        if (existing) {
          themeId = existing.id
        } else {
          const created = await props.api.createTheme({ creatorId: props.creatorId, name })
          themeId = created.theme.id
        }
      } else if (choice.kind === 'theme') {
        themeId = choice.themeId
      } else {
        themeId = null
      }
      if (themeId !== props.currentThemeId) {
        await props.api.updateEntry({ id: props.entryId, patch: { themeId } })
      }
      await props.onChanged()
      try {
        props.onClose()
      } catch {
        // ignore
      }
    } catch (err) {
      if (mountedRef.current) {
        setError(errorMessage(err))
        setBusy(false)
        props.onError?.(errorMessage(err))
      }
    }
  }

  const select = (next: ThemeChoice): void => {
    setChoice(next)
    setError('')
  }

  return (
    <Modal
      title="更改主题"
      onClose={props.onClose}
      dismissable={!busy}
      size="sm"
      footer={
        <>
          <button type="button" className="mcb-btn mcb-btn-ghost" onClick={props.onClose} disabled={busy}>
            取消
          </button>
          <button type="button" className="mcb-btn mcb-btn-primary" onClick={() => void apply()} disabled={busy || !choice}>
            {busy ? '保存中…' : '确定'}
          </button>
        </>
      }
    >
      <p className="mcb-modal-desc">
        {props.entryTitle}
        {props.creatorName ? ` · ${props.creatorName}` : ''}
      </p>
      <div className="mcb-options" role="radiogroup" aria-label="选择主题">
        {ordered.map((theme) => {
          const selected = choice?.kind === 'theme' && choice.themeId === theme.id
          return (
            <button
              key={theme.id}
              type="button"
              role="radio"
              aria-checked={selected}
              className="mcb-option"
              data-selected={selected ? 'true' : undefined}
              onClick={() => select({ kind: 'theme', themeId: theme.id })}
              disabled={busy}
            >
              <span aria-hidden="true">{selected ? '●' : '○'}</span>
              <span className="mcb-option-name">{theme.name}</span>
              {theme.id === props.currentThemeId ? <span className="mcb-option-tag">当前</span> : null}
            </button>
          )
        })}
        <button
          type="button"
          role="radio"
          aria-checked={choice?.kind === 'new'}
          className="mcb-option"
          data-selected={choice?.kind === 'new' ? 'true' : undefined}
          onClick={() => select({ kind: 'new' })}
          disabled={busy}
        >
          <span aria-hidden="true">{choice?.kind === 'new' ? '●' : '○'}</span>
          <span className="mcb-option-name">新建主题并移入…</span>
        </button>
        {choice?.kind === 'new' ? (
          <input
            className="mcb-input"
            data-autofocus
            value={newName}
            onChange={(event) => {
              setNewName(event.target.value)
              setError('')
            }}
            placeholder="新主题名称"
            aria-label="新主题名称"
            disabled={busy}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault()
                void apply()
              }
            }}
          />
        ) : null}
        <button
          type="button"
          role="radio"
          aria-checked={choice?.kind === 'unsorted'}
          className="mcb-option"
          data-selected={choice?.kind === 'unsorted' ? 'true' : undefined}
          onClick={() => select({ kind: 'unsorted' })}
          disabled={busy}
        >
          <span aria-hidden="true">{choice?.kind === 'unsorted' ? '●' : '○'}</span>
          <span className="mcb-option-name">移回待整理</span>
          {props.currentThemeId === null ? <span className="mcb-option-tag">当前</span> : null}
        </button>
      </div>
      {error ? (
        <p className="mcb-error-text" role="alert">
          {error}
        </p>
      ) : null}
    </Modal>
  )
}

// ---------------------------------------------------------------------------
// One-line theme suggestion row (shared by cards and the detail header)
// ---------------------------------------------------------------------------

export function SuggestionRow(props: {
  suggestion: ThemeSuggestion | undefined
  busy?: boolean
  onAdopt: () => void
  onRegenerate?: () => void
  onChangeTheme?: () => void
  onDismiss?: () => void
}): React.ReactElement | null {
  const view = suggestionView(props.suggestion)
  if (!view) return null
  return (
    <div className="mcb-suggest" data-tone={view.tone}>
      <span className="mcb-suggest-text">{view.text}</span>
      {view.canAdopt ? (
        <button
          type="button"
          className="mcb-textbtn"
          disabled={props.busy}
          onClick={(event) => {
            event.stopPropagation()
            props.onAdopt()
          }}
        >
          采用
        </button>
      ) : null}
      {props.onChangeTheme ? (
        <button
          type="button"
          className="mcb-textbtn"
          onClick={(event) => {
            event.stopPropagation()
            props.onChangeTheme?.()
          }}
        >
          改主题
        </button>
      ) : null}
      {view.canRegenerate && props.onRegenerate ? (
        <button
          type="button"
          className="mcb-textbtn"
          disabled={props.busy}
          onClick={(event) => {
            event.stopPropagation()
            props.onRegenerate?.()
          }}
        >
          重新建议
        </button>
      ) : null}
      {view.canDismiss && props.onDismiss ? (
        <button
          type="button"
          className="mcb-textbtn"
          disabled={props.busy}
          onClick={(event) => {
            event.stopPropagation()
            props.onDismiss?.()
          }}
        >
          忽略
        </button>
      ) : null}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Empty state
// ---------------------------------------------------------------------------

export function EmptyState(props: {
  title: string
  desc?: string
  action?: React.ReactNode
  art?: React.ReactNode
}): React.ReactElement {
  return (
    <div className="mcb-empty">
      <div className="mcb-empty-art" aria-hidden="true">
        {props.art ?? <IconCardBookmark size={34} />}
      </div>
      <p className="mcb-empty-title">{props.title}</p>
      {props.desc ? <p className="mcb-empty-desc">{props.desc}</p> : null}
      {props.action ? <div className="mcb-empty-actions">{props.action}</div> : null}
    </div>
  )
}
