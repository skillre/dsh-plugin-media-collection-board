/**
 * "添加内容" dialog: paste share text → preview candidates → choose → confirm.
 * Preview is mandatory; creator-homepage candidates are never turned into a
 * fake video list, and a link-only candidate explains that only the link can be
 * saved for now.
 */
import React from 'react'
import type { CollectionApi } from './api.js'
import type { ConfirmImportResponse, ImportCandidate, ImportPick, PreviewImportResponse } from '../types.js'
import { IconRefresh } from './icons.js'
import { errorMessage, formatDate, formatDuration, randomId } from './logic.js'
import { Modal } from './ui.js'

export interface AddDialogProps {
  api: CollectionApi
  onClose: () => void
  onImported: (result: ConfirmImportResponse) => void | Promise<void>
  onViewEntry: (entryId: string) => void
}

export function isSelectableCandidate(candidate: ImportCandidate): boolean {
  if (!candidate) return false
  if (candidate.kind !== 'video') return false
  if (candidate.alreadySaved) return false
  return candidate.previewState === 'resolved' || candidate.canSaveOnly === true
}

export function AddDialog(props: AddDialogProps): React.ReactElement {
  const { api } = props
  const [text, setText] = React.useState('')
  const [previewing, setPreviewing] = React.useState(false)
  const [preview, setPreview] = React.useState<PreviewImportResponse | null>(null)
  const [previewError, setPreviewError] = React.useState('')
  const [previewMessage, setPreviewMessage] = React.useState('')
  const [selected, setSelected] = React.useState<Record<number, boolean>>({})
  const [note, setNote] = React.useState('')
  const [confirming, setConfirming] = React.useState(false)
  const [confirmError, setConfirmError] = React.useState('')
  const requestIdRef = React.useRef<string>(randomId('import'))
  const textareaRef = React.useRef<HTMLTextAreaElement>(null)

  const candidates = preview?.candidates ?? []
  const unsupportedLinks = preview?.unsupported ?? []
  const pickedIndexes = candidates
    .map((candidate, index) => (selected[index] && isSelectableCandidate(candidate) ? index : -1))
    .filter((index) => index >= 0)
  const selectedCount = pickedIndexes.length

  const onTextChange = (value: string): void => {
    setText(value)
    setPreview(null)
    setPreviewError('')
    setPreviewMessage('')
    setConfirmError('')
    setSelected({})
  }

  const runPreview = async (): Promise<void> => {
    if (previewing) return
    const trimmed = text.trim()
    if (trimmed === '') {
      setPreviewError('先粘贴视频链接或分享文案。')
      return
    }
    setPreviewing(true)
    setPreviewError('')
    setPreviewMessage('')
    setConfirmError('')
    try {
      const res = await api.previewImport(trimmed)
      const list = Array.isArray(res.candidates) ? res.candidates : []
      const unsupported = Array.isArray(res.unsupported) ? res.unsupported : []
      setPreview(res)
      const nextSelected: Record<number, boolean> = {}
      if (list.length === 1 && isSelectableCandidate(list[0])) nextSelected[0] = true
      setSelected(nextSelected)
      if (list.length === 0 && unsupported.length === 0) {
        setPreviewError(res.message || '没有识别到可收藏的链接。请检查链接是否完整；支持抖音视频链接、分享文案与博主主页链接。')
      } else if (res.message) {
        setPreviewMessage(res.message)
      }
    } catch (err) {
      setPreview(null)
      setSelected({})
      setPreviewError(errorMessage(err) || '识别链接时出了问题，请稍后重试。')
    } finally {
      setPreviewing(false)
    }
  }

  const toggle = (index: number): void => {
    const candidate = candidates[index]
    if (!candidate || !isSelectableCandidate(candidate)) return
    setSelected((prev) => ({ ...prev, [index]: !prev[index] }))
    setConfirmError('')
  }

  const confirm = async (): Promise<void> => {
    if (confirming || selectedCount === 0) return
    const picks: ImportPick[] = pickedIndexes.map((index) => {
      const candidate = candidates[index]
      const pick: ImportPick = { url: candidate.url, kind: candidate.kind }
      if (candidate.videoId) pick.videoId = candidate.videoId
      if (candidate.title) pick.title = candidate.title
      if (candidate.authorName) pick.authorName = candidate.authorName
      return pick
    })
    setConfirming(true)
    setConfirmError('')
    try {
      const res = await api.confirmImport({
        picks,
        ...(note.trim() !== '' ? { note: note.trim() } : {}),
        requestId: requestIdRef.current,
      })
      setConfirming(false)
      await props.onImported(res)
    } catch (err) {
      setConfirming(false)
      setConfirmError(errorMessage(err))
    }
  }

  const label = selectedCount === 1 ? '收藏这条' : `收藏所选（${selectedCount} 条）`

  return (
    <Modal
      title="添加内容"
      eyebrow="ADD TO LIBRARY  /  01"
      headerExtra={
        <div className="mcb-add-steps" aria-hidden="true">
          <span data-state={preview === null ? 'current' : 'done'}>01 粘贴</span>
          <span data-state={preview === null ? 'upcoming' : 'current'}>02 预览</span>
          <span data-state="upcoming">03 收藏</span>
        </div>
      }
      onClose={props.onClose}
      dismissable={!confirming}
      size="lg"
    >
      <p className="mcb-modal-desc mcb-add-desc">
        粘贴抖音视频链接、分享文案或博主主页链接，先识别、预览，再确认收藏。也可以直接粘贴一段带链接的分享文字，不需要手动清理。
      </p>
      <div className="mcb-field">
        <div className="mcb-add-labelrow">
          <span className="mcb-field-label">分享文案或链接</span>
          <span className="mcb-hint-text">不需要手动清理文案，系统会自动提取链接</span>
        </div>
        <textarea
          ref={textareaRef}
          className="mcb-textarea mcb-add-text"
          data-autofocus
          value={text}
          onChange={(event) => onTextChange(event.target.value)}
          placeholder="例如：复制抖音分享文案，或粘贴 https://www.douyin.com/video/… 链接"
          aria-label="粘贴分享文案或链接"
          disabled={confirming}
          onKeyDown={(event) => {
            if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
              event.preventDefault()
              void runPreview()
            }
          }}
        />
        <div className="mcb-add-editorfoot">
          <span className="mcb-hint-text">⌘/Ctrl + Enter 快速识别 · 只先识别，不会直接写入资料库</span>
          {preview !== null ? (
            <button
              type="button"
              className="mcb-textbtn"
              onClick={() => void runPreview()}
              disabled={previewing || confirming || text.trim() === ''}
            >
              <IconRefresh size={12} /> {previewing ? '识别中…' : '重新识别'}
            </button>
          ) : null}
        </div>
        {previewError ? (
          <p className="mcb-error-text" role="alert">
            {previewError}
          </p>
        ) : null}
      </div>

      {previewMessage ? <p className="mcb-hint-text">{previewMessage}</p> : null}

      {preview && candidates.length > 0 ? (
        <div className="mcb-candidates" aria-label="识别结果">
          {candidates.map((candidate, index) => {
            const selectable = isSelectableCandidate(candidate)
            const checked = selected[index] === true && selectable
            const isCreator = candidate.kind === 'creator'
            const linkOnly = candidate.previewState === 'link-only'
            const unavailable = candidate.previewState === 'unavailable'
            const title = isCreator
              ? candidate.authorName || '博主主页'
              : candidate.title && candidate.title.trim() !== ''
                ? candidate.title
                : '待识别视频'
            const reasons: string[] = []
            if (candidate.reason) reasons.push(candidate.reason)
            if (isCreator) {
              reasons.push('当前还不能读取博主主页视频列表，因此不会显示可勾选的视频清单。可以先只收藏单条视频链接：改贴具体视频的分享链接即可。')
            } else if (linkOnly) {
              reasons.push('暂时读不到标题、封面等详细信息，但这条链接可以先保存，稍后再补全。')
            } else if (unavailable) {
              reasons.push(candidate.canSaveOnly ? '详细信息暂时不可用；仍可先保存链接，稍后再补全。' : '当前无法保存这条链接。')
            }
            return (
              <div
                key={candidate.url + '-' + index}
                className="mcb-cand"
                data-disabled={selectable ? undefined : 'true'}
                data-testid="import-candidate"
              >
                {selectable ? (
                  <input
                    type="checkbox"
                    className="mcb-cand-check"
                    checked={checked}
                    onChange={() => toggle(index)}
                    aria-label={`选择 ${title}`}
                    disabled={confirming}
                  />
                ) : null}
                {candidate.coverUrl ? (
                  <div className="mcb-cover">
                    <img src={candidate.coverUrl} alt="" loading="lazy" referrerPolicy="no-referrer" />
                  </div>
                ) : null}
                <div className="mcb-cand-main">
                  <div className="mcb-cand-title">{title}</div>
                  <div className="mcb-cand-meta">
                    {isCreator ? <span>博主主页链接</span> : <span>视频</span>}
                    {candidate.authorName && !isCreator ? <span>{candidate.authorName}</span> : null}
                    {typeof candidate.durationSeconds === 'number' && formatDuration(candidate.durationSeconds) ? (
                      <span>时长 {formatDuration(candidate.durationSeconds)}</span>
                    ) : null}
                    {candidate.publishedAt && formatDate(candidate.publishedAt) ? (
                      <span>发布 {formatDate(candidate.publishedAt)}</span>
                    ) : null}
                    {candidate.alreadySaved ? (
                      <React.Fragment>
                        <span className="mcb-chip" data-tone="ok">
                          已收藏
                        </span>
                        {candidate.savedEntryId ? (
                          <button
                            type="button"
                            className="mcb-textbtn"
                            onClick={() => props.onViewEntry(candidate.savedEntryId as string)}
                          >
                            查看
                          </button>
                        ) : null}
                      </React.Fragment>
                    ) : null}
                  </div>
                  {!isCreator && !candidate.alreadySaved ? (
                    <div className="mcb-cand-meta">
                      <span className="mcb-chip" data-tone={candidate.capabilities?.transcript ? 'ok' : 'muted'}>
                        文字稿：{candidate.capabilities?.transcript ? '可生成' : '当前不可用'}
                      </span>
                      <span className="mcb-chip" data-tone={candidate.capabilities?.comments ? 'ok' : 'muted'}>
                        热门评论：{candidate.capabilities?.comments ? '可采集' : '当前不可用'}
                      </span>
                    </div>
                  ) : null}
                  {reasons.map((reason, reasonIndex) => (
                    <div className="mcb-cand-reason" key={reasonIndex}>
                      {reason}
                    </div>
                  ))}
                  <div className="mcb-hint-text" style={{ wordBreak: 'break-all' }}>
                    {candidate.url}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      ) : null}

      {preview && unsupportedLinks.length > 0 ? (
        <div className="mcb-callout" data-tone="warn">
          <span className="mcb-callout-title">有 {unsupportedLinks.length} 个链接不能收藏</span>
          {unsupportedLinks.map((item, index) => (
            <p className="mcb-hint-text" key={item.url + '-' + index}>
              <code className="mcb-code">{item.url}</code>：{item.reason || '暂不支持这种链接'}
            </p>
          ))}
          <p className="mcb-hint-text">可以改贴抖音视频链接，或只复制单条视频的分享链接再识别。</p>
        </div>
      ) : null}

      {preview !== null ? (
        <label className="mcb-add-note">
          <span className="mcb-field-label">为什么收藏（可选）</span>
          <input
            className="mcb-input"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="一句话记下当时的理由，会存进这条收藏的「我的笔记」"
            disabled={confirming}
          />
        </label>
      ) : null}

      {confirmError ? (
        <p className="mcb-error-text" role="alert">
          {confirmError}
        </p>
      ) : null}

      <div className="mcb-modal-foot">
        <span className="mcb-modal-foothint">
          <IconRefresh size={12} /> 支持抖音视频链接、分享文案与博主主页链接
        </span>
        <span className="mcb-modal-footactions">
          <button type="button" className="mcb-btn mcb-btn-ghost" onClick={props.onClose} disabled={confirming}>
            取消
          </button>
          {preview === null ? (
            <button
              type="button"
              className="mcb-btn mcb-btn-primary mcb-identify"
              onClick={() => void runPreview()}
              disabled={previewing || confirming || text.trim() === ''}
            >
              {previewing ? '识别中…' : <React.Fragment><IconRefresh size={14} /> 识别链接</React.Fragment>}
            </button>
          ) : (
            <button
              type="button"
              className="mcb-btn mcb-btn-primary mcb-confirm-import"
              onClick={() => void confirm()}
              disabled={selectedCount === 0 || confirming}
            >
              {confirming ? '正在收藏…' : label}
            </button>
          )}
        </span>
      </div>
    </Modal>
  )
}
