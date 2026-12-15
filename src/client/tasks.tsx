/**
 * Task drawer: per-entry task cards built from `snapshot.tasks`, with step
 * chips, last-attempt time, plain-language failures ("what happened" + "what
 * you can do"), retry for the failed step, cancel for active tasks, and a jump
 * to the matching settings group.
 */
import React from 'react'
import type { CollectionApi } from './api.js'
import type { Failure, LibrarySnapshot, TaskRecord, TaskStep } from '../types.js'
import { IconClose, IconTasks } from './icons.js'
import { Cover } from './ui.js'
import {
  entryTitle,
  errorMessage,
  formatDateTimeShort,
  isActiveTask,
  lastAttemptAt,
  nextActionLabel,
  nextActionToSettings,
  taskStateLabel,
  taskStepStateLabel,
  taskStepTone,
  type SettingsGroupId,
} from './logic.js'

export interface TasksDrawerProps {
  api: CollectionApi
  snapshot: LibrarySnapshot
  onClose: () => void
  onChanged: () => void | Promise<void>
  onOpenSettings: (group: SettingsGroupId) => void
  onOpenEntry: (entryId: string) => void
}

function stepLabel(step: TaskStep): string {
  if (step.label && step.label.trim() !== '') return step.label
  switch (step.key) {
    case 'fetch-info':
      return '读取视频信息'
    case 'media':
      return '准备临时媒体'
    case 'transcribe':
      return '获取文字稿'
    case 'tags':
      return '整理 AI 标签'
    case 'comments':
      return '采集热门评论'
    case 'suggest':
      return '生成分类建议'
    default:
      return String(step.key)
  }
}

function taskTone(task: TaskRecord): 'ok' | 'busy' | 'warn' | 'muted' {
  if (task.state === 'queued' || task.state === 'running') return 'busy'
  if (task.state === 'failed') return 'warn'
  if (task.state === 'succeeded') return 'ok'
  if (task.state === 'partial') return 'warn'
  return 'muted'
}

export function taskSortKey(task: TaskRecord): number {
  if (task.state === 'running') return 0
  if (task.state === 'queued') return 1
  if (task.state === 'failed' || task.state === 'partial') return 2
  return 3
}

export function TasksDrawer(props: TasksDrawerProps): React.ReactElement {
  const { api, snapshot } = props
  const [busyKey, setBusyKey] = React.useState<string | null>(null)
  const [actionError, setActionError] = React.useState('')
  const [notice, setNotice] = React.useState('')
  const onCloseRef = React.useRef(props.onClose)
  onCloseRef.current = props.onClose

  React.useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !event.defaultPrevented) onCloseRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const titleOf = (entryId: string): string => {
    const summary = (snapshot.entries ?? []).find((entry) => entry.id === entryId)
    return summary ? entryTitle(summary) : '已删除的收藏'
  }

  const tasks = (snapshot.tasks ?? []).slice().sort((a, b) => {
    const rank = taskSortKey(a) - taskSortKey(b)
    if (rank !== 0) return rank
    const at = Date.parse(a.updatedAt || a.createdAt || '')
    const bt = Date.parse(b.updatedAt || b.createdAt || '')
    return (Number.isFinite(bt) ? bt : 0) - (Number.isFinite(at) ? at : 0)
  })
  const runningTasks = tasks.filter((task) => task.state === 'running' || task.state === 'queued').length
  const attentionTasks = tasks.filter((task) => task.state === 'failed' || task.state === 'partial').length
  const tasksSummary =
    tasks.length === 0
      ? '还没有任务'
      : runningTasks + attentionTasks === 0
        ? '所有任务均已完成'
        : `${runningTasks} 个进行中  ·  ${attentionTasks} 个需处理`

  const retryStep = async (task: TaskRecord, step: TaskStep): Promise<void> => {
    const key = task.id + ':' + step.key
    if (busyKey) return
    setBusyKey(key)
    setActionError('')
    setNotice('')
    try {
      await api.retryTaskStep({ taskId: task.id, step: step.key })
      setNotice('已重新排队未完成的步骤，不会新建收藏。')
      await props.onChanged()
    } catch (err) {
      setActionError(errorMessage(err))
    } finally {
      setBusyKey(null)
    }
  }

  const cancelTask = async (task: TaskRecord): Promise<void> => {
    if (busyKey) return
    setBusyKey(task.id + ':cancel')
    setActionError('')
    setNotice('')
    try {
      await api.cancelTask(task.id)
      setNotice('任务已取消，已产生的文字稿、评论快照与笔记会保留。')
      await props.onChanged()
    } catch (err) {
      setActionError(errorMessage(err))
    } finally {
      setBusyKey(null)
    }
  }

  const renderFailure = (task: TaskRecord, failure: Failure | undefined, step?: TaskStep): React.ReactNode => {
    if (!failure) return null
    const targetGroup = nextActionToSettings(failure.nextAction)
    const actionLabel = nextActionLabel(failure.nextAction)
    const canRetry = step !== undefined && failure.retryable !== false
    const retrying = busyKey === task.id + ':' + (step?.key ?? '')
    return (
      <div className="mcb-failure" key={(step?.key ?? 'task') + '-' + (failure.at ?? '')}>
        <div className="mcb-failure-msg">{failure.message || '这一步没有成功。'}</div>
        {failure.hint ? <div className="mcb-failure-hint">怎么办：{failure.hint}</div> : null}
        <div className="mcb-task-actions">
          {canRetry ? (
            <button
              type="button"
              className="mcb-btn mcb-btn-sm"
              disabled={busyKey !== null}
              onClick={() => step && void retryStep(task, step)}
            >
              {retrying ? '重试中…' : '重试'}
            </button>
          ) : null}
          {targetGroup ? (
            <button type="button" className="mcb-btn mcb-btn-sm" onClick={() => props.onOpenSettings(targetGroup)}>
              {actionLabel || '去设置'}
            </button>
          ) : null}
          {failure.nextAction === 'open-dsh-models' ? (
            <span className="mcb-hint-text">请在 DSH 的模型设置中配置或切换模型。</span>
          ) : null}
        </div>
      </div>
    )
  }

  return (
    <React.Fragment>
      <button type="button" className="mcb-scrim" aria-label="关闭任务面板" onClick={props.onClose} />
      <aside className="mcb-drawer" role="dialog" aria-modal="true" aria-label="任务">
        <div className="mcb-drawer-head">
          <div className="mcb-drawer-headmain">
            <h2 className="mcb-drawer-title">
              <IconTasks size={18} /> 任务
            </h2>
            <p className="mcb-drawer-sub">{tasksSummary}</p>
          </div>
          <button type="button" className="mcb-iconbtn" aria-label="关闭任务面板" title="关闭 (Esc)" onClick={props.onClose}>
            <IconClose />
          </button>
        </div>
        <div className="mcb-drawer-body">
          {actionError ? (
            <p className="mcb-error-text" role="alert">
              {actionError}
            </p>
          ) : null}
          {notice ? (
            <p className="mcb-hint-text" role="status">
              {notice}
            </p>
          ) : null}
          {tasks.length === 0 ? (
            <div className="mcb-empty">
              <div className="mcb-empty-art" aria-hidden="true">
                <IconTasks size={30} />
              </div>
              <p className="mcb-empty-title">暂时没有任务</p>
              <p className="mcb-empty-desc">添加收藏或刷新内容后，读取信息、转写、评论与分类建议的步骤会出现在这里。</p>
            </div>
          ) : (
            tasks.map((task) => {
              const entryExists = (snapshot.entries ?? []).some((entry) => entry.id === task.entryId)
              const taskEntry = (snapshot.entries ?? []).find((entry) => entry.id === task.entryId)
              const active = isActiveTask(task)
              const attempt = lastAttemptAt(task)
              const stepFailures = (task.steps ?? []).filter((step) => step.state === 'failed')
              const detailLines = (task.steps ?? []).filter((step) => step.detail && step.detail.trim() !== '')
              return (
                <div className="mcb-task" key={task.id} data-testid="task-card">
                  <div className="mcb-task-head">
                    {taskEntry ? <Cover url={taskEntry.coverUrl} size={20} /> : null}
                    <div className="mcb-task-headmain">
                      <div className="mcb-task-titleline">
                        <h3 className="mcb-task-title">
                          {entryExists ? (
                            <button
                              type="button"
                              className="mcb-linkbtn"
                              onClick={() => {
                                props.onOpenEntry(task.entryId)
                                props.onClose()
                              }}
                            >
                              {titleOf(task.entryId)}
                            </button>
                          ) : (
                            titleOf(task.entryId)
                          )}
                        </h3>
                        <span className="mcb-chip" data-tone={taskTone(task)}>
                          {task.kind === 'refresh' ? '刷新' : '导入'} · {taskStateLabel(task.state)}
                        </span>
                      </div>
                      <div className="mcb-task-meta">
                        <span>最近尝试：{formatDateTimeShort(attempt) || '尚无记录'}</span>
                        {typeof task.requestKey === 'string' && task.requestKey !== '' ? null : null}
                      </div>
                    </div>
                  </div>
                  <ul className="mcb-steps" aria-label="任务步骤">
                    {(task.steps ?? []).map((step) => (
                      <li key={step.key} className="mcb-step" data-tone={taskStepTone(step.state)} title={step.error?.message || step.detail || undefined}>
                        {stepLabel(step)} · {taskStepStateLabel(step.state)}
                        {step.attempts > 1 ? `（第 ${step.attempts} 次）` : ''}
                      </li>
                    ))}
                  </ul>
                  {detailLines.map((step) => (
                    <p className="mcb-hint-text" key={'detail-' + step.key}>
                      {stepLabel(step)}：{step.detail}
                    </p>
                  ))}
                  {stepFailures.map((step) => renderFailure(task, step.error, step))}
                  {stepFailures.length === 0 ? renderFailure(task, task.error) : null}
                  <div className="mcb-task-actions">
                    {active ? (
                      <button
                        type="button"
                        className="mcb-btn mcb-btn-sm"
                        disabled={busyKey !== null}
                        onClick={() => void cancelTask(task)}
                      >
                        {busyKey === task.id + ':cancel' ? '取消中…' : '取消任务'}
                      </button>
                    ) : null}
                  </div>
                </div>
              )
            })
          )}
        </div>
      </aside>
    </React.Fragment>
  )
}
