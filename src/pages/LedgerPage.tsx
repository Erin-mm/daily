import { useState, type FormEvent } from 'react'
import { useTodo } from '../context/TodoContext'
import { useNow } from '../hooks/useNow'
import {
  formatHours,
  formatRate,
  getCompSummary,
  getMonthStats,
  getPeriodStats,
  type PeriodKey,
} from '../lib/work'
import { toDateKey } from '../lib/date'

const PERIODS: { key: PeriodKey; label: string }[] = [
  { key: 'week', label: '周' },
  { key: 'month', label: '月' },
  { key: 'year', label: '年' },
]

function hoursLabel(hours: number) {
  return Number.isInteger(hours) ? String(hours) : hours.toFixed(1)
}

function shortDate(dateKey: string) {
  const [, month, day] = dateKey.split('-')
  return `${month}/${day}`
}

export function LedgerPage() {
  const { work, tasksByDate, useCompTime, addOvertime, goToComp } = useTodo()
  const now = useNow(30_000)
  const todayKey = toDateKey(now)
  const [isAdding, setIsAdding] = useState(false)
  const [period, setPeriod] = useState<PeriodKey>('month')
  const [draft, setDraft] = useState({ dateKey: todayKey, hours: '2', note: '' })

  const month = getMonthStats(work, now, tasksByDate)
  const comp = getCompSummary(work, todayKey)
  const view = getPeriodStats(work, period, now, tasksByDate)
  const overtimeCount = work.overtime.filter((entry) => !entry.deletedAt).length
  const compUseCount = work.compUses.filter((entry) => !entry.deletedAt && entry.minutes > 0).length
  const maxOvertime = Math.max(1, ...view.bars)
  const delta = view.score - 100
  const worthCopy =
    view.overtimeHours < 1
      ? `这段时间没怎么加班，时薪还稳在 ${formatRate(view.onDutyRate)}。`
      : delta > 0
        ? `加班把在岗时薪压到 ${formatRate(view.onDutyRate)}，摸鱼又拉回 ${formatRate(view.fishRate)}，比在岗高 ${delta}%。`
        : delta === 0
          ? `加班把在岗时薪压到 ${formatRate(view.onDutyRate)}，摸鱼刚好抹平。`
          : `加班把在岗时薪压到 ${formatRate(view.onDutyRate)}，摸鱼也只拉回 ${formatRate(view.fishRate)}，比在岗低 ${Math.abs(delta)}%。`

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const hours = Number(draft.hours)
    if (!draft.dateKey || !Number.isFinite(hours) || hours <= 0) {
      return
    }
    addOvertime({ dateKey: draft.dateKey, hours, note: draft.note })
    setIsAdding(false)
    setDraft({ dateKey: todayKey, hours: '2', note: '' })
  }

  function handleUseComp(minutes: number) {
    const hours = formatHours(minutes)
    if (!window.confirm(`用掉 ${hours}小时调休？会先进先出消耗最早到期的那张。`)) {
      return
    }
    useCompTime(minutes)
  }

  return (
    <>
      <div className="stat-strip">
        <div>
          <span>本月加班</span>
          <strong>
            {hoursLabel(month.overtimeHours)} <small>小时</small>
          </strong>
        </div>
        <div>
          <span>调休可用</span>
          <strong>
            {hoursLabel(month.availableHours)} <small>小时</small>
          </strong>
        </div>
        <div>
          <span>摸鱼占比</span>
          <strong>
            {month.averageFishPercent} <small>%</small>
          </strong>
        </div>
      </div>

      <div className="list-head">
        <p>调休 · {comp.activeCount} 张在有效期</p>
        <div className="list-actions">
          {comp.expiredMinutes > 0 && <span>已失效 {formatHours(comp.expiredMinutes)}小时</span>}
          <button
            className="mini-add"
            type="button"
            onClick={() => setIsAdding((open) => !open)}
          >
            {isAdding ? '收起' : '＋ 补记'}
          </button>
        </div>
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
            <button type="submit">记上</button>
          </div>
        </form>
      )}

      {comp.coupons.length === 0 ? (
        <p className="empty-line">
          {comp.expiredMinutes > 0 ? '调休都用完了，或者已经过期。' : '还没有调休，加班后会自动生成一张。'}
        </p>
      ) : (
        comp.coupons.slice(0, 3).map((coupon) => (
          <button
            className={coupon.isUrgent ? 'coupon urgent' : 'coupon'}
            type="button"
            key={coupon.id}
            title="点击用掉这张调休"
            onClick={() => handleUseComp(coupon.remaining)}
          >
            <span className="amt">
              {formatHours(coupon.remaining)}
              <i>小时</i>
            </span>
            <span className="meta">
              <span className="meta-line">
                {shortDate(coupon.dateKey)} 加班
                <em> · {coupon.note || `${formatHours(coupon.minutes)}小时`}</em>
              </span>
            </span>
            <span className={coupon.isUrgent ? 'left' : 'left calm'}>剩 {coupon.daysLeft} 天</span>
          </button>
        ))
      )}

      <button className="ledger-more" type="button" onClick={goToComp}>
        <span>调休明细</span>
        <small>{overtimeCount} 条加班 · {compUseCount} 次用掉</small>
        <i aria-hidden="true">›</i>
      </button>

      <div className="card worth-card">
        <div className="card-head">
          <p className="label">{view.title}</p>
          <div className="seg" role="tablist" aria-label="性价比统计周期">
            {PERIODS.map((item) => (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={period === item.key}
                className={period === item.key ? 'seg-btn on' : 'seg-btn'}
                onClick={() => setPeriod(item.key)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
        <div className="worth">
          <div className="worth-main">
            <div className="worth-score-row">
              <p className="worth-score">
                {view.score}
                <i>分</i>
              </p>
              <span className="badge badge--green">
                {delta >= 15 ? '时间套利者' : delta >= 0 ? '不亏' : '被加班按住'}
              </span>
            </div>
            <p className="worth-title">{worthCopy}</p>
          </div>
          <div className="rate-table">
            <div className="rate-row">
              <span>名义时薪</span>
              <b>{formatRate(view.nominalRate)}</b>
            </div>
            <div className="rate-row">
              <span>在岗时薪</span>
              <b>{formatRate(view.onDutyRate)}</b>
            </div>
            <div className="rate-row hl">
              <span>摸鱼修正</span>
              <b>{formatRate(view.fishRate)}</b>
            </div>
          </div>
        </div>

        <div className="spark" aria-hidden="true">
          {view.bars.map((hours, index) => (
            <i
              key={index}
              className={[
                hours > 0 ? '' : 'empty',
                hours > 0 && index === view.activeBar ? 'now' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              style={{
                height:
                  hours > 0 ? `${Math.max(10, Math.round((hours / maxOvertime) * 100))}%` : undefined,
              }}
            />
          ))}
        </div>
        <div className="spark-axis">
          <span>{view.barsLabel}</span>
          <span>{view.totalsLabel}</span>
        </div>
      </div>

    </>
  )
}
