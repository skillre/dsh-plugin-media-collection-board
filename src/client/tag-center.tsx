/**
 * Tag center overview: distribution ring, top tags, selectable vocabulary and
 * the range/tag-filter controls. Pure presentation plus local tag-vocabulary
 * search state; the board owns filtering and writes.
 */
import React from 'react'
import type { CollectionScope, EntrySummary, Tag } from '../types.js'

export interface TagCenterHeaderProps {
  tags: Tag[]
  baseEntries: EntrySummary[]
  selectedTagIds: string[]
  match: 'any' | 'all'
  filteredCount: number
  rangeLabel: string
  rangeKey: string
  rangeOptions: Array<{ key: string; label: string; scope: CollectionScope }>
  onRangeChange: (scope: CollectionScope) => void
  onToggleTag: (tagId: string) => void
  onClearTags: () => void
  onMatchChange: (match: 'any' | 'all') => void
  onExit: () => void
}

interface TagCount {
  tag: Tag
  count: number
}

function computeCounts(entries: EntrySummary[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const entry of entries) {
    const ids = new Set((entry.tags ?? []).map((binding) => binding.tagId))
    for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  return counts
}

export function TagCenterOverview(props: TagCenterHeaderProps): React.ReactElement {
  const [tagQuery, setTagQuery] = React.useState('')
  const counts = React.useMemo(() => computeCounts(props.baseEntries), [props.baseEntries])
  const counted: TagCount[] = React.useMemo(
    () =>
      props.tags
        .map((tag) => ({ tag, count: counts.get(tag.id) ?? 0 }))
        .filter((item) => item.count > 0)
        .sort((a, b) => b.count - a.count || a.tag.name.localeCompare(b.tag.name, 'zh')),
    [props.tags, counts],
  )
  const top = counted.slice(0, 5)
  const other = counted.slice(5)
  const otherCount = other.reduce((sum, item) => sum + item.count, 0)
  const assignments = counted.reduce((sum, item) => sum + item.count, 0)
  const tagged = props.baseEntries.filter((entry) => (entry.tags ?? []).some((binding) => counts.has(binding.tagId))).length
  const total = props.baseEntries.length
  const selected = new Set(props.selectedTagIds)
  const query = tagQuery.trim().toLowerCase()
  const visible = query === '' ? counted : counted.filter((item) => item.tag.name.toLowerCase().includes(query))
  const selectedTags = props.selectedTagIds
    .map((id) => props.tags.find((tag) => tag.id === id))
    .filter((tag): tag is Tag => tag !== undefined)

  const radius = 15.9155
  let offset = 0
  const segments = assignments === 0
    ? []
    : [...top.map((item, index) => ({ ...item, index, count: item.count })), ...(otherCount > 0 ? [{ count: otherCount, other: true as const }] : [])]
  const segmentData = segments.map((item) => {
    const percent = assignments > 0 ? (item.count / assignments) * 100 : 0
    const data = { percent, offset, index: 'index' in item ? item.index : -1, other: 'other' in item }
    offset += percent
    return data
  })
  const summary = counted.length === 0
    ? '当前范围内还没有标签。'
    : `共 ${assignments} 次标签关联，覆盖 ${tagged} / ${total} 条收藏。${top.map((item) => `${item.tag.name} ${item.count} 次`).join('，')}${otherCount > 0 ? `，其余 ${other.length} 个标签 ${otherCount} 次` : ''}。`

  return (
    <div className="mcb-tagcenter">
      <div className="mcb-tagcenter-head">
        <div className="mcb-tagcenter-heading">
          <div className="mcb-crumb">
            <span className="mcb-crumb-eyebrow">TAGS  /  TAG CENTER</span>
            <h2 className="mcb-crumb-name">标签中心</h2>
            <span className="mcb-crumb-count">统计范围：{props.rangeLabel}</span>
          </div>
          <p className="mcb-hint-text mcb-tagcenter-sub">按标签查看和筛选收藏，一个条目可命中多个标签。</p>
        </div>
        <div className="mcb-tagcenter-actions">
          <label className="mcb-sortlabel">
            范围
            <select
              className="mcb-select"
              aria-label="标签统计范围"
              value={props.rangeKey}
              onChange={(event) => {
                const option = props.rangeOptions.find((item) => item.key === event.target.value)
                if (option !== undefined) props.onRangeChange(option.scope)
              }}
            >
              {props.rangeOptions.map((option) => (
                <option key={option.key} value={option.key}>{option.label}</option>
              ))}
            </select>
          </label>
          <button type="button" className="mcb-btn mcb-btn-ghost mcb-btn-sm" onClick={props.onExit}>
            退出标签中心
          </button>
        </div>
      </div>

      <div className="mcb-tagcenter-grid">
        <section className="mcb-tagstats" aria-label="标签分布">
          <div className="mcb-ringwrap">
            <svg className="mcb-ring" viewBox="0 0 42 42" role="img" aria-label={summary}>
              <circle cx="21" cy="21" r={radius} fill="none" stroke="var(--dsw-alias-bg-layer-2)" strokeWidth="5.5" />
              {segmentData.map((segment, idx) => (
                <circle
                  key={idx}
                  cx="21"
                  cy="21"
                  r={radius}
                  fill="none"
                  className={segment.other ? 'mcb-ring-other' : `mcb-ring-seg mcb-ring-seg-${segment.index}`}
                  strokeWidth="5.5"
                  strokeDasharray={`${segment.percent} ${100 - segment.percent}`}
                  strokeDashoffset={-segment.offset}
                  transform="rotate(-90 21 21)"
                />
              ))}
            </svg>
            <div className="mcb-ringcenter" aria-hidden="true">
              <strong>{assignments}</strong>
              <span>次标注</span>
              <small>覆盖 {tagged} / {total}</small>
            </div>
          </div>
          <div className="mcb-legend" role="group" aria-label="标签分布图例">
            {top.map((item, index) => {
              const active = selected.has(item.tag.id)
              return (
                <button
                  key={item.tag.id}
                  type="button"
                  className="mcb-legend-item"
                  data-active={active ? 'true' : undefined}
                  aria-pressed={active}
                  onClick={() => props.onToggleTag(item.tag.id)}
                >
                  <span className={`mcb-legend-dot mcb-legend-dot-${index}`} aria-hidden="true" />
                  <span className="mcb-legend-name">{item.tag.name}</span>
                  <span className="mcb-legend-count">{item.count}</span>
                </button>
              )
            })}
            {other.length > 0 ? (
              <div className="mcb-legend-item mcb-legend-other">
                <span className="mcb-legend-dot mcb-legend-dot-other" aria-hidden="true" />
                <span className="mcb-legend-name">其余 {other.length} 个标签</span>
                <span className="mcb-legend-count">{otherCount}</span>
              </div>
            ) : null}
          </div>
          <p className="mcb-hint-text">按标签关联次数统计；一条收藏可计入多个标签。</p>
        </section>

        <section className="mcb-tagvocab" aria-label="全部标签">
          <div className="mcb-tagvocab-head">
            <input
              className="mcb-input"
              value={tagQuery}
              onChange={(event) => setTagQuery(event.target.value)}
              placeholder="搜索标签…"
              aria-label="搜索标签"
            />
            <span className="mcb-tagvocab-count">{counted.length} 个标签</span>
          </div>
          <div className="mcb-tagvocab-list" role="group" aria-label="标签词表">
            {visible.length === 0 ? (
              <p className="mcb-hint-text">{counted.length === 0 ? '这个范围内还没有标签。' : '没有找到这个标签。'}</p>
            ) : null}
            {visible.map((item) => {
              const active = selected.has(item.tag.id)
              return (
                <button
                  key={item.tag.id}
                  type="button"
                  className="mcb-tagvocab-item"
                  data-selected={active ? 'true' : undefined}
                  aria-pressed={active}
                  onClick={() => props.onToggleTag(item.tag.id)}
                >
                  <span className="mcb-tagvocab-name">{active ? '✓ ' : ''}{item.tag.name}</span>
                  <span className="mcb-tagvocab-n">{item.count} 条</span>
                </button>
              )
            })}
          </div>
        </section>
      </div>

      <div className="mcb-tagfilters" aria-label="已选标签">
        {selectedTags.length > 0 ? (
          <>
            <span className="mcb-tagfilters-label">已选 {selectedTags.length} 个标签：</span>
            {selectedTags.map((tag) => (
              <button
                key={tag.id}
                type="button"
                className="mcb-chip-remove"
                onClick={() => props.onToggleTag(tag.id)}
                title={`移除标签：${tag.name}`}
                aria-label={`移除标签：${tag.name}`}
              >
                {tag.name} <span className="mcb-chip-x" aria-hidden="true">×</span>
              </button>
            ))}
            {selectedTags.length > 1 ? (
              <label className="mcb-sortlabel">
                标签关系
                <select
                  className="mcb-select"
                  value={props.match}
                  aria-label="多标签筛选关系"
                  onChange={(event) => props.onMatchChange(event.target.value === 'all' ? 'all' : 'any')}
                >
                  <option value="any">含任一标签</option>
                  <option value="all">同时包含全部</option>
                </select>
              </label>
            ) : null}
            <button type="button" className="mcb-btn mcb-btn-ghost mcb-btn-sm" onClick={props.onClearTags}>
              清除标签
            </button>
            <span className="mcb-tagfilters-count">当前显示 {props.filteredCount} 条</span>
          </>
        ) : (
          <span className="mcb-hint-text">选择标签后在这里显示筛选条件；统计图不随标签筛选重算。</span>
        )}
      </div>
    </div>
  )
}
