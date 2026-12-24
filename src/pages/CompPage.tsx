import { useState, type FormEvent } from 'react'
import { useTodo } from '../context/TodoContext'
import { useNow } from '../hooks/useNow'
import { addDaysKey, formatHours } from '../lib/work'
import { daysBetween, toDateKey } from '../lib/date'

type CompTab = 'unused' | 'used' | 'expired'

const TABS: { key: CompTab; label: string }[] = [
  { key: 'unused', label: '未使用' },
  { key: 'used', label: '已使用' },
  { key: 'expired', label: '已过期' },
]

type PoolItem = {
  id: string
  dateKey: string
  minutes: number
  remaining: number
  expiresKey: string
  daysLeft: number
  note?: string
  createdAt: string
}

function hoursLabel(hours: number) {
  return Number.isInteger(hours) ? String(hours) : hours.toFixed(1)
}

function shortDate(dateKey: string) {
  const [, month, day] = dateKey.split('-')
  return `${month}/${day}`
}

export function CompPage() {
  const {
    work,
    useCompTime,
    addOvertime,
    updateOvertime,
    deleteOvertime,
    undoCompUse,
  } = useTodo()
  const now = useNow(30_000)
  const todayKey = toDateKey(now)
  const [tab, setTab] = useState<CompTab>('unused')
  const [isAdding, setIsAdding] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState({ dateKey: todayKey, hours: '2', note: '' })

  // 与 getCompSummary 同一套 FIFO 扣减，但保留全部条目以便按状态分类
  const validDays = work.settings.compValidDays
  const pool: PoolItem[] = work.overtime
    .filter((entry) => !entry.deletedAt && entry.minutes > 0)
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey) || a.createdAt.localeCompare(b.createdAt))
    .map((entry) => {
      const expiresKey = addDaysKey(entry.dateKey, validDays)
      return {
        id: entry.id,
        dateKey: entry.dateKey,
        minutes: entry.minutes,
        remaining: entry.minutes,
        expiresKey,
        daysLeft: daysBetween(todayKey, expiresKey),
        note: entry.note,
        createdAt: entry.createdAt,
      }
    })

  let usedLeft = work.compUses
    .filter((entry) => !entry.deletedAt)
    .reduce((total, entry) => total + entry.minutes, 0)
  for (const item of pool) {
    if (usedLeft <= 0) break
    const take = Math.min(item.remaining, usedLeft)
    item.remaining -= take
    usedLeft -= take
  }

  const unused = pool
    .filter((item) => item.remaining > 0 && item.expiresKey >= todayKey)
    .sort((a, b) => a.daysLeft - b.daysLeft)
  const expired = pool
    .filter((item) => item.remaining > 0 && item.expiresKey < todayKey)
    .sort((a, b) => b.dateKey.localeCompare(a.dateKey))
  const usedUp = pool
    .filter((item) => item.remaining === 0)
    .sort((a, b) => b.dateKey.localeCompare(a.dateKey))
  const compUses = work.compUses
    .filter((entry) => !entry.deletedAt && entry.minutes > 0)
    .sort((a, b) => b.dateKey.localeCompare(a.dateKey) || b.createdAt.localeCompare(a.createdAt))

  const unusedMinutes = unused.reduce((sum, item) => sum + item.remaining, 0)
  const usedMinutes = compUses.reduce((sum, entry) => sum + entry.minutes, 0)
  const expiredMinutes = expired.reduce((sum, item) => sum + item.remaining, 0)

  function closeForm() {
    setIsAdding(false)
    setEditingId(null)
    setDraft({ dateKey: todayKey, hours: '2', note: '' })
  }

  function startAdd() {
    if (editingId) {
      closeForm()
      return
    }
    setIsAdding((open) => !open)
  }

  function startEdit(item: PoolItem) {
    setEditingId(item.id)
    setIsAdding(true)
    setDraft({
      dateKey: item.dateKey,
      hours: hoursLabel(item.minutes / 60),
      note: item.note ?? '',
    })
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const hours = Number(draft.hours)
    if (!draft.dateKey || !Number.isFinite(hours) || hours <= 0) {
      return
    }
    if (editingId) {
      updateOvertime(editingId, { dateKey: draft.dateKey, hours, note: draft.note })
    } else {
      addOvertime({ dateKey: draft.dateKey, hours, note: draft.note })
    }
    closeForm()
  }

  function handleUseComp(minutes: number) {
    if (!window.confirm(`用掉 ${formatHours(minutes)}小时调休？会先进先出消耗最早到期的那张。`)) {
      return
    }
    useCompTime(minutes)
  }

  function handleDeleteOvertime(item: PoolItem) {
    if (
      !window.confirm(
        `删掉 ${shortDate(item.dateKey)} 的 ${formatHours(item.minutes)}小时加班？对应调休也会一起扣回。`,
      )
    ) {
      return
    }
    if (editingId === item.id) {
      closeForm()
    }
    deleteOvertime(item.id)
  }

  function handleUndoCompUse(entry: (typeof compUses)[number]) {
    if (!window.confirm(`恢复 ${shortDate(entry.dateKey)} 用掉的 ${formatHours(entry.minutes)}小时调休？`)) {
      return
    }
    undoCompUse(entry.id)
  }

  return (
    <>
      <div className="stat-strip">
        <div>
          <span>未使用</span>
          <strong>
            {hoursLabel(unusedMinutes / 60)} <small>小时</small>
          </strong>
        </div>
        <div>
          <span>已使用</span>
          <strong>
            {hoursLabel(usedMinutes / 60)} <small>小时</small>
          </strong>
        </div>
        <div>
          <span>已过期</span>
          <strong>
            {hoursLabel(expiredMinutes / 60)} <small>小时</small>
          </strong>
        </div>
      </div>

      <div className="list-head comp-head">
        <div className="seg" role="tablist" aria-label="调休状态">
          {TABS.map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={tab === item.key}
              className={tab === item.key ? 'seg-btn on' : 'seg-btn'}
              onClick={() => setTab(item.key)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <button className="mini-add" type="button" onClick={startAdd}>
          {editingId ? '取消修改' : isAdding ? '收起' : '＋ 补记'}
        </button>
      </div>

      {isAdding && (
        <form className="ledger-form" onSubmit={handleSubmit}>
          <label>
            <span>日期</span>
            <input
              type="date"
              value={draft.dateKey}
              max={todayKey}
              onChange={(event) => setDraft((current) => ({ ...current, dateKey: event.target.value }))}
            />
          </label>
          <label>
            <span>小时</span>
            <input
              type="number"
              min="0.5"
              step="0.5"
              value={draft.hours}
              onChange={(event) => setDraft((current) => ({ ...current, hours: event.target.value }))}
            />
          </label>
          <label className="ledger-form-note">
            <span>备注</span>
            <input
              type="text"
              value={draft.note}
              placeholder="为什么加班（可留空）"
              onChange={(event) => setDraft((current) => ({ ...current, note: event.target.value }))}
            />
          </label>
          <div className="ledger-form-actions">
            {editingId && (
              <button className="ghost" type="button" onClick={closeForm}>
                取消
              </button>
            )}
            <button type="submit">{editingId ? '保存' : '记上'}</button>
          </div>
        </form>
      )}

      {tab === 'unused' && (
        <div className="ledger-rows">
          {unused.length === 0 ? (
            <p className="empty-line">没有可用的调休。</p>
          ) : (
            unused.map((item) => (
              <div className="ledger-row" key={item.id}>
                <span className="row-date">{shortDate(item.dateKey)}</span>
                <span className="row-amt">{formatHours(item.remaining)}小时</span>
                <span className="row-note">
                  {item.note || `${formatHours(item.minutes)}小时加班`} · 剩 {item.daysLeft} 天
                </span>
                <span className="row-actions">
                  <button type="button" onClick={() => handleUseComp(item.remaining)}>
                    用掉
                  </button>
                  <button type="button" onClick={() => startEdit(item)}>
                    改
                  </button>
                  <button type="button" onClick={() => handleDeleteOvertime(item)}>
                    删
                  </button>
                </span>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'used' && (
        <>
          {compUses.length > 0 && (
            <div className="ledger-section">
              <div className="list-head">
                <p>用掉记录 · {compUses.length} 次</p>
              </div>
              <div className="ledger-rows">
                {compUses.map((entry) => (
                  <div className="ledger-row" key={entry.id}>
                    <span className="row-date">{shortDate(entry.dateKey)}</span>
                    <span className="row-amt">用掉 {formatHours(entry.minutes)}小时</span>
                    <span className="row-note">调休</span>
                    <span className="row-actions">
                      <button type="button" onClick={() => handleUndoCompUse(entry)}>
                        恢复
                      </button>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {usedUp.length > 0 && (
            <div className="ledger-section">
              <div className="list-head">
                <p>已用完的加班 · {usedUp.length} 条</p>
              </div>
              <div className="ledger-rows">
                {usedUp.map((item) => (
                  <div className="ledger-row" key={item.id}>
                    <span className="row-date">{shortDate(item.dateKey)}</span>
                    <span className="row-amt">{formatHours(item.minutes)}小时</span>
                    <span className="row-note">{item.note || '加班'}</span>
                    <span className="row-actions">
                      <button type="button" onClick={() => startEdit(item)}>
                        改
                      </button>
                      <button type="button" onClick={() => handleDeleteOvertime(item)}>
                        删
                      </button>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {compUses.length === 0 && usedUp.length === 0 && (
            <p className="empty-line">还没有用掉调休。</p>
          )}
        </>
      )}

      {tab === 'expired' && (
        <div className="ledger-rows">
          {expired.length === 0 ? (
            <p className="empty-line">没有过期的调休。</p>
          ) : (
            expired.map((item) => (
              <div className="ledger-row" key={item.id}>
                <span className="row-date">{shortDate(item.dateKey)}</span>
                <span className="row-amt">{formatHours(item.remaining)}小时</span>
                <span className="row-note">
                  {item.note || '加班'} · {shortDate(item.expiresKey)} 到期
                </span>
                <span className="row-actions">
                  <button type="button" onClick={() => startEdit(item)}>
                    改
                  </button>
                  <button type="button" onClick={() => handleDeleteOvertime(item)}>
                    删
                  </button>
                </span>
              </div>
            ))
          )}
        </div>
      )}
    </>
  )
}
