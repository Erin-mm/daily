import { useEffect, useRef, useState } from 'react'
import './App.css'
import './themes.css'
import { AppHeader, type TabKey } from './components/AppHeader'
import { TabBar } from './components/TabBar'
import { WidgetApp } from './components/WidgetApp'
import { TodoProvider, useTodo } from './context/TodoContext'
import { BatchPage } from './pages/BatchPage'
import { CalendarPage } from './pages/CalendarPage'
import { CompPage } from './pages/CompPage'
import { DiaryListPage } from './pages/DiaryListPage'
import { DiaryPage } from './pages/DiaryPage'
import { LedgerPage } from './pages/LedgerPage'
import { SettingsPage } from './pages/SettingsPage'
import { TodayPage } from './pages/TodayPage'
import { WeeklyPage } from './pages/WeeklyPage'

const isWidgetWindow =
  typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('widget')

// 把当前风格写到 <html data-theme>，CSS 里按主题覆盖变量和组件样式
function ThemeSync() {
  const { work } = useTodo()
  useEffect(() => {
    document.documentElement.dataset.theme = work.settings.theme || 'mint'
  }, [work.settings.theme])
  return null
}

function MainApp() {
  const { currentView, featureSettings, goToTasks, goToToday, settingsSection } = useTodo()
  const [tab, setTab] = useState<TabKey>(() => {
    const initial = new URLSearchParams(window.location.search).get('tab')
    return initial === 'ledger' || initial === 'week' ? initial : 'today'
  })
  const isSubView = currentView !== 'tasks'
  const bodyRef = useRef<HTMLDivElement>(null)

  // 切换页面时回到顶部，避免停在底部只看到最后一块内容、下面一片空白
  useEffect(() => {
    if (bodyRef.current) {
      bodyRef.current.scrollTop = 0
    }
  }, [currentView, tab, settingsSection])

  // 锁定滚动位置：隐藏的 checkbox / 按钮抢焦点时，Chromium 会把滚动容器滚到它的绝对位置，
  // 表现为点开关或同步后页面「往上飞」。这里在任何控件获得焦点后把滚动位置还原。
  useEffect(() => {
    const body = bodyRef.current
    if (!body) return
    const restore = () => {
      const saved = body.dataset.savedScroll
      if (saved != null) {
        body.scrollTop = Number(saved)
        delete body.dataset.savedScroll
      }
    }
    const onMouseDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null
      if (target?.closest('.switch, button')) {
        body.dataset.savedScroll = String(body.scrollTop)
      }
    }
    body.addEventListener('mousedown', onMouseDown)
    body.addEventListener('focusin', restore)
    return () => {
      body.removeEventListener('mousedown', onMouseDown)
      body.removeEventListener('focusin', restore)
    }
  }, [])

  // 从桌面卡片点进来时，直接回到今天
  useEffect(() => {
    return window.dailyDesktop?.onNavigate?.((view) => {
      if (view === 'today') {
        goToToday()
        setTab('today')
      }
    })
  }, [goToToday])

  function changeTab(next: TabKey) {
    if (next === 'today') {
      goToToday()
    } else if (isSubView) {
      goToTasks()
    }
    setTab(next)
  }

  return (
    <>
      <ThemeSync />
      <main className="app-shell">
      <section className={isSubView ? 'win win--page' : 'win'} aria-label="Daily">
        <AppHeader tab={tab} onTabChange={changeTab} />

        <div ref={bodyRef} className={isSubView ? 'win-body win-body--page' : 'win-body'}>
          {currentView === 'calendar' && featureSettings.calendarEnabled && <CalendarPage />}
          {currentView === 'diary' && featureSettings.diaryEnabled && <DiaryPage />}
          {currentView === 'diaryList' && featureSettings.diaryEnabled && <DiaryListPage />}
          {currentView === 'batch' && <BatchPage />}
          {currentView === 'comp' && <CompPage />}
          {currentView === 'settings' && <SettingsPage />}

          {!isSubView && tab === 'today' && <TodayPage />}
          {!isSubView && tab === 'ledger' && <LedgerPage />}
          {!isSubView && tab === 'week' && <WeeklyPage />}
        </div>

        {!isSubView && <TabBar tab={tab} onChange={changeTab} />}
      </section>
      </main>
    </>
  )
}

function App() {
  if (isWidgetWindow) {
    return (
      <TodoProvider syncEnabled={false}>
        <ThemeSync />
        <WidgetApp />
      </TodoProvider>
    )
  }

  return (
    <TodoProvider>
      <MainApp />
    </TodoProvider>
  )
}

export default App
