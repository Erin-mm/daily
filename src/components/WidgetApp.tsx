import { useEffect, useState } from 'react'
import { useTodo } from '../context/TodoContext'
import { useNow } from '../hooks/useNow'
import { formatCountdown, formatHours, formatMoney, getShiftStats, timeToMinutes } from '../lib/work'
import { getInitial } from '../lib/profile'

export function WidgetApp() {
  const { work, profile, todayCompletedCount, todayFishMinutes, clockOut } = useTodo()
  const now = useNow(1000)
  const stats = getShiftStats(work, now, todayCompletedCount, todayFishMinutes)
  const settings = work.settings
  const [collapsed, setCollapsed] = useState(false)

  useEffect(() => {
    let alive = true
    void window.dailyDesktop?.getWidgetState?.().then((state) => {
      if (alive && state) {
        setCollapsed(Boolean(state.collapsed))
      }
    })
    return () => {
      alive = false
    }
  }, [])

  function toggleCollapsed(next: boolean) {
    setCollapsed(next)
    void window.dailyDesktop?.setWidgetCollapsed?.(next)
  }

  function openDetails() {
    void window.dailyDesktop?.openMainWindow?.({ view: 'today' })
  }

  const worked = `${Math.floor(stats.elapsedMinutes / 60)}小时${String(stats.elapsedMinutes % 60).padStart(2, '0')}分钟`
  const caption =
    stats.state === 'before'
      ? `${settings.workStart} 上班`
      : stats.state === 'working'
        ? `${settings.workEnd} 下班 · 已上 ${worked}`
        : stats.state === 'overtime'
          ? `加班 ${formatHours(stats.overtimeMinutes)}小时`
          : `已下班 · 上了 ${worked}`

  const countdown =
    stats.state === 'off'
      ? '收工'
      : stats.state === 'overtime'
        ? `${formatHours(stats.overtimeMinutes)}小时`
        : formatCountdown(stats.countdownMinutes)
  const countdownMinute = Math.max(0, Math.round(stats.countdownMinutes))
  const countdownNode =
    (stats.state === 'working' || stats.state === 'before') && countdownMinute < 60 ? (
      <>
        {countdownMinute}
        <em className="w-unit">分钟</em>
      </>
    ) : (
      countdown
    )

  const miniLabel =
    stats.state === 'before'
      ? '距上班'
      : stats.state === 'working'
        ? '后下班'
        : stats.state === 'overtime'
          ? '加班'
          : ''

  const canLogOvertime =
    stats.state === 'off' &&
    now.getHours() * 60 + now.getMinutes() >= timeToMinutes(settings.overtimeStart)

  return (
    <div className="widget-root">
      <div className={collapsed ? 'widget is-collapsed' : 'widget'}>
        {collapsed ? (
          <>
            <div className="w-mini-row">
              <button type="button" className="w-mini-tap" onClick={openDetails} aria-label="打开 Daily">
                <strong>{countdownNode}</strong>
                {miniLabel && <span>{miniLabel}</span>}
              </button>
              <em>{formatMoney(stats.earnings)}</em>
              <button
                type="button"
                className="w-mini-toggle"
                aria-label="展开卡片"
                onClick={() => toggleCollapsed(false)}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M6 15l6-6 6 6" />
                </svg>
              </button>
            </div>
            <div className="w-track w-track--mini" aria-hidden="true">
              <i style={{ width: `${Math.round(stats.progress * 100)}%` }} />
            </div>
          </>
        ) : (
          <>
            <div className="w-top">
              {profile.avatar ? (
                <div className="w-avatar has-image">
                  <img src={profile.avatar} alt="" />
                </div>
              ) : (
                <div className="w-avatar" aria-hidden="true">
                  <span>{getInitial(profile.name) || '猫'}</span>
                </div>
              )}
              <div className="w-actions">
                {stats.isClockedOut || stats.state === 'working' ? null : canLogOvertime ? (
                  <button type="button" className="w-btn" onClick={clockOut}>
                    加班
                  </button>
                ) : null}
                <button
                  type="button"
                  className="w-btn w-btn--ghost"
                  aria-label="打开 Daily"
                  onClick={openDetails}
                >
                  <svg viewBox="0 0 16 16" aria-hidden="true">
                    <path d="M5.5 3.5h7v7M12.5 3.5 4 12" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="w-btn w-btn--ghost"
                  aria-label="收起卡片"
                  onClick={() => toggleCollapsed(true)}
                >
                  <svg viewBox="0 0 16 16" aria-hidden="true">
                    <path d="M4 8h8" />
                  </svg>
                </button>
              </div>
            </div>

            <div
              className="w-body"
              role="button"
              tabIndex={0}
              onClick={openDetails}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  openDetails()
                }
              }}
              aria-label="打开 Daily"
            >
              <p className="w-cd">{countdownNode}</p>
              <p className="w-cap">{caption}</p>

              <div className="w-track" aria-hidden="true">
                <i style={{ width: `${Math.round(stats.progress * 100)}%` }} />
              </div>

              <div className="w-foot">
                <b>{formatMoney(stats.earnings)}</b>
                <span className="sep" />
                <span className="w-fish">
                  摸鱼 {stats.fishIndex} · {stats.fishBadge}
                </span>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
