import { useTodo } from '../context/TodoContext'
import { useNow } from '../hooks/useNow'

export type TabKey = 'today' | 'ledger' | 'week'

const TAB_TITLES: Record<TabKey, string> = {
  today: '今天',
  ledger: '时间账本',
  week: '周报',
}

function formatEyebrow(now: Date) {
  const weekday = new Intl.DateTimeFormat('zh-CN', { weekday: 'short' }).format(now)
  const month = now.getMonth() + 1
  const day = now.getDate()

  return `${weekday} ${month}/${day}`
}

const VERSION_LABEL = `v${__APP_VERSION__}`

type AppHeaderProps = {
  tab: TabKey
  onTabChange: (tab: TabKey) => void
}

export function AppHeader({ tab, onTabChange }: AppHeaderProps) {
  const {
    currentView,
    goBack,
    goToCalendar,
    goToSettings,
    openDiaryList,
    openDiaryDate,
    todayKey,
    featureSettings,
    githubSyncStatus,
    syncGitHubNow,
    headerTitle,
  } = useTodo()
  const now = useNow(60_000)
  const isSubView = currentView !== 'tasks'

  return (
    <header className="win-top">
      <div className="win-top-title">
        {isSubView && (
          <button className="icon-btn back-btn" type="button" aria-label="返回" onClick={goBack}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M14.5 6 9 12l5.5 6" />
            </svg>
          </button>
        )}
        <div>
          <p className="eyebrow">
            Daily {VERSION_LABEL}
            {isSubView ? '' : ` · ${formatEyebrow(now)}`}
          </p>
          <h1>{isSubView ? (typeof headerTitle === 'string' ? headerTitle : headerTitle.primary) : TAB_TITLES[tab]}</h1>
        </div>
      </div>

      <div className="win-actions">
        {isSubView ? (
          <>
            {currentView === 'diary' && featureSettings.diaryEnabled && (
              <button
                className="icon-btn"
                type="button"
                aria-label="全部日记"
                onClick={openDiaryList}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M6.5 4.5h11A2.5 2.5 0 0 1 20 7v10a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17V7a2.5 2.5 0 0 1 2.5-2.5Z" />
                  <path d="M8 9h8M8 12h8M8 15h5" />
                </svg>
              </button>
            )}
            <button className="icon-btn" type="button" aria-label="回到今天" onClick={() => onTabChange('today')}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 10.5 12 4l8 6.5" />
                <path d="M6.5 9.5V20h11V9.5" />
              </svg>
            </button>
          </>
        ) : (
          <>
            {tab === 'today' && featureSettings.calendarEnabled && (
              <button className="icon-btn" type="button" aria-label="打开日历" onClick={goToCalendar}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="4" y="5.5" width="16" height="14.5" rx="3" />
                  <path d="M4 10h16M8.5 3.8v3.4M15.5 3.8v3.4" />
                </svg>
              </button>
            )}
            {tab === 'today' && featureSettings.diaryEnabled && (
              <button
                className="icon-btn"
                type="button"
                aria-label="打开日记"
                onClick={() => openDiaryDate(todayKey)}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 20.4 4.9 13.3a4.6 4.6 0 0 1 6.5-6.5l.6.6.6-.6a4.6 4.6 0 0 1 6.5 6.5Z" />
                </svg>
              </button>
            )}
            <button
              className={githubSyncStatus.state === 'syncing' ? 'icon-btn is-spinning' : 'icon-btn'}
              type="button"
              aria-label="立即同步"
              title={githubSyncStatus.message}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => void syncGitHubNow()}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M20 11a8 8 0 0 0-13.7-4.6L4 8.6" />
                <path d="M4 4v4.6h4.6" />
                <path d="M4 13a8 8 0 0 0 13.7 4.6L20 15.4" />
                <path d="M20 20v-4.6h-4.6" />
              </svg>
            </button>
            <button
              className="icon-btn"
              type="button"
              aria-label="设置"
              onClick={() => goToSettings()}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 8h5.2" />
                <circle cx="11.6" cy="8" r="2.2" />
                <path d="M13.8 8H20" />
                <path d="M4 16h8.2" />
                <circle cx="14.6" cy="16" r="2.2" />
                <path d="M16.8 16H20" />
              </svg>
            </button>
          </>
        )}
      </div>
    </header>
  )
}
