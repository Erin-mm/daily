import { Fragment, useMemo, useState, type FormEvent } from 'react'
import { useTodo } from '../context/TodoContext'
import { useNow } from '../hooks/useNow'
import { fromDateKey } from '../lib/date'
import {
  formatClock,
  formatHours,
  formatMinutesShort,
  formatMoney,
  getShiftStats,
  timeToMinutes,
} from '../lib/work'

function formatDuration(minutes: number) {
  const total = Math.max(0, Math.round(minutes))
  const hours = Math.floor(total / 60)
  const rest = total % 60
  if (hours <= 0) {
    return `${rest}分钟`
  }
  return `${hours}小时${String(rest).padStart(2, '0')}分钟`
}

const STATE_LABELS = {
  before: '还没上班',
  working: '工作中',
  off: '已下班',
  overtime: '已加班',
} as const

const DURATION_CHOICES = [1, 30, 60]

export function TodayPage() {
  const {
    selectedDate,
    todayKey,
    selectedTasks,
    completedCount,
    newTask,
    setNewTask,
    handleAddTask,
    toggleTask,
    setTaskFishMinutes,
    deleteTask,
    openBatchView,
    hasBatchSchedule,
    work,
    todayCompletedCount,
    todayFishMinutes,
    clockOut,
    openDiaryDate,
    openDiaryList,
    diaryEntries,
    isReadOnlyDate,
    error,
  } = useTodo()
  const now = useNow(1000)
  const [showHow, setShowHow] = useState(false)
  const [showWorkDetail, setShowWorkDetail] = useState(false)
  const [isAdding, setIsAdding] = useState(false)
  const [durationTaskId, setDurationTaskId] = useState<string | null>(null)
  const [customMinutes, setCustomMinutes] = useState('')
  const [customEditing, setCustomEditing] = useState(false)

  const stats = getShiftStats(work, now, todayCompletedCount, todayFishMinutes)
  const isToday = selectedDate === todayKey
  const settings = work.settings
  const canLogOvertime =
    stats.state === 'off' &&
    now.getHours() * 60 + now.getMinutes() >= timeToMinutes(settings.overtimeStart)
  const todayDiary = diaryEntries.find((entry) => entry.dateKey === todayKey)
  const fishMinutes = Math.round(stats.fishMinutes)
  const fishShare = stats.fishPercent
  const countdownMinute = Math.max(0, Math.round(stats.countdownMinutes))
  const countdownNode = (() => {
    if (stats.state === 'off') {
      return '已下班'
    }
    if (stats.state === 'overtime') {
      return (
        <>
          {formatHours(stats.overtimeMinutes)}
          <em className="cd-unit">小时</em>
        </>
      )
    }
    const hours = Math.floor(countdownMinute / 60)
    if (hours > 0) {
      return `${hours}:${String(countdownMinute % 60).padStart(2, '0')}`
    }
    return (
      <>
        {countdownMinute}
        <em className="cd-unit">分钟</em>
      </>
    )
  })()
  const countdownLabel =
    stats.state === 'before'
      ? '距离上班'
      : stats.state === 'working'
        ? '距离下班'
        : stats.state === 'overtime'
          ? '加班时长'
          : '今天结束'

  const listTitle = useMemo(() => {
    if (isToday) {
      return '今天要做'
    }
    const date = fromDateKey(selectedDate)
    return `${date.getMonth() + 1}/${date.getDate()} 要做`
  }, [isToday, selectedDate])

  function submitTask(event: FormEvent<HTMLFormElement>) {
    if (!newTask.trim()) {
      setIsAdding(false)
      return
    }
    handleAddTask(event)
    setIsAdding(false)
  }

  function toggleDurationPicker(taskId: string, initial?: number) {
    setDurationTaskId((current) => (current === taskId ? null : taskId))
    setCustomMinutes(initial && initial > 0 ? String(initial) : '')
    setCustomEditing(false)
  }

  function closeDurationPicker() {
    setDurationTaskId(null)
    setCustomMinutes('')
    setCustomEditing(false)
  }

  function completeWithMinutes(taskId: string, minutes: number, isDone = false) {
    if (!Number.isFinite(minutes) || minutes <= 0) {
      return
    }
    if (isDone) {
      setTaskFishMinutes(taskId, minutes)
    } else {
      toggleTask(taskId, minutes)
    }
    closeDurationPicker()
  }

  return (
    <>
      <section className="shift-strip" aria-label="今日状态">
        <div className="strip-top">
          <span className={stats.state === 'working' ? 'chip chip--live' : 'chip'}>
            {STATE_LABELS[stats.state]}
          </span>
          <div className="strip-countdown">
            <strong>{countdownNode}</strong>
            <span>{countdownLabel}</span>
          </div>
          {canLogOvertime && (
            <button
              className="shift-action shift-action--quiet"
              type="button"
              title="平时不用打卡，只有加班了才点一下记下班时间"
              onClick={clockOut}
            >
              记加班
            </button>
          )}
          <button
            className="strip-detail"
            type="button"
            aria-expanded={showWorkDetail}
            onClick={() => setShowWorkDetail((open) => !open)}
          >
            {showWorkDetail ? '收起' : '工时详情 ›'}
          </button>
        </div>
        <div className="strip-metrics">
          <span>
            已上班 <b>{formatDuration(stats.elapsedMinutes)}</b>
          </span>
          <span>
            今日已赚 <b className="money">{formatMoney(stats.earnings)}</b>
          </span>
          <span>
            摸鱼 <b>{formatMinutesShort(fishMinutes)}</b>
          </span>
        </div>
      </section>

      {showWorkDetail && (
        <section className="shift-card" aria-label="今日工时">
          <div className="shift-head">
          <span className={stats.state === 'working' ? 'chip chip--live' : 'chip'}>
            {STATE_LABELS[stats.state]}
          </span>
          <span className="shift-times">
            {settings.workStart}–{settings.workEnd}
            {settings.lunchEnabled ? ` · 午休 ${formatMinutesShort(settings.lunchMinutes)}` : ''}
          </span>
          {stats.isClockedOut ? (
            <span className="shift-done">
              {stats.overtimeMinutes > 0
                ? `加班至 ${formatClock(stats.clockOutAt)}`
                : '已下班'}
            </span>
          ) : canLogOvertime ? (
            <button
              className="shift-action shift-action--quiet"
              type="button"
              title="平时不用打卡，只有加班了才点一下记下班时间"
              onClick={clockOut}
            >
              记加班
            </button>
          ) : null}
          <button
            className="strip-detail"
            type="button"
            onClick={() => setShowWorkDetail(false)}
          >
            收起
          </button>
        </div>

        <div className="shift-main">
          <div className="shift-cd">
            <p className="cd-label">{countdownLabel}</p>
            <p className={stats.state === 'off' ? 'cd cd--text' : 'cd'}>{countdownNode}</p>
            <p className="cd-sub">
              已上班 <strong>{formatDuration(stats.elapsedMinutes)}</strong>
              {stats.overtimeMinutes > 0 ? ` · 加班 ${formatHours(stats.overtimeMinutes)}小时` : ''}
            </p>
          </div>
          <div className="ring" aria-label={`今日进度 ${Math.round(stats.progress * 100)}%`}>
            <svg viewBox="0 0 76 76" aria-hidden="true">
              <circle className="track" cx="38" cy="38" r="32" />
              <circle
                className="arc"
                cx="38"
                cy="38"
                r="32"
                strokeDasharray="201"
                strokeDashoffset={201 * (1 - stats.progress)}
              />
            </svg>
            <span className="ring-num">{Math.round(stats.progress * 100)}%</span>
          </div>
        </div>

        <div className="metrics">
          <div>
            <span>今日已赚</span>
            <strong className="money">{formatMoney(stats.earnings)}</strong>
          </div>
          <div>
            <span>摸鱼时长</span>
            <strong>{formatMinutesShort(fishMinutes)}</strong>
          </div>
          <div>
            <span>加班 · {settings.overtimeStart} 起算</span>
            <strong className={stats.overtimeMinutes > 0 ? undefined : 'quiet'}>
              {stats.overtimeMinutes > 0 ? `${formatHours(stats.overtimeMinutes)}小时` : '—'}
            </strong>
          </div>
        </div>

        <div className="fish-row">
          <div className="fish-line">
            <p className="label">摸鱼指数</p>
            <p className="fish-num">
              <strong>{stats.fishIndex}</strong>
              <em>/100</em>
            </p>
            <span className="badge">{stats.fishBadge}</span>
            <button
              className="how-btn"
              type="button"
              aria-expanded={showHow}
              aria-controls="fish-how"
              onClick={() => setShowHow((open) => !open)}
            >
              怎么算的
            </button>
          </div>

          <div className="fish-bar" aria-hidden="true">
            <i className="seg-work" style={{ width: `${100 - fishShare}%` }} />
            <i className="seg-fish" style={{ width: `${fishShare}%` }} />
          </div>

          <div className="fish-meta">
            <span>
              干活 <b>{formatDuration(Math.max(0, stats.regularMinutes - fishMinutes))}</b> · 摸鱼{' '}
              <b>{formatMinutesShort(fishMinutes)}</b>
            </span>
            <span className="fish-source">完成 {stats.completedTasks} 件</span>
          </div>

          {showHow && (
            <div className="how-body" id="fish-how">
              完成 <b>{stats.completedTasks}</b> 件，耗时加起来{' '}
              <b>{formatMinutesShort(todayFishMinutes)}</b>
              <br />在岗 <b>{formatMinutesShort(stats.regularMinutes)}</b>，摸鱼{' '}
              <b>{formatMinutesShort(stats.fishMinutes)}</b>（占 <b>{stats.fishPercent}%</b>
              ，不会超过在岗时间）
              <br />÷（在岗 <b>{formatMinutesShort(stats.regularMinutes)}</b> ＋ 加班{' '}
              <b>{formatMinutesShort(stats.overtimeMinutes)}</b> × 0.5）＝ 指数{' '}
              <b>{stats.fishIndex}</b>
              <br />
              任务按「工作无关的私事」算，每件按你勾完成时选的耗时记；没选过的按默认{' '}
              {formatMinutesShort(settings.defaultTaskFishMinutes)}。
            </div>
          )}
        </div>
      </section>
      )}
      <section className="task-hero" aria-label={listTitle}>
        <div className="list-head">
          <p>
            {listTitle}
            <i className="hero-sun" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <circle cx="12" cy="12" r="4.2" />
                <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" />
              </svg>
            </i>
          </p>
          <span>
            {completedCount} / {selectedTasks.length}
          </span>
        </div>

        <div className="task-list">
          {selectedTasks.length === 0 && !isAdding && (
            <p className="task-empty">
              {isReadOnlyDate ? '这一天没有任务。' : '今天还没有任务，加一件小事就够。'}
            </p>
          )}

          {selectedTasks.map((task) => (
            <Fragment key={task.id}>
              <div className={task.completed ? 'task done' : 'task'}>
                <button
                  className="task-check"
                  type="button"
                  aria-pressed={task.completed}
                  aria-label={task.text}
                  disabled={isReadOnlyDate}
                  onClick={() => {
                    if (task.completed) {
                      toggleTask(task.id)
                      return
                    }
                    if (task.recurringRuleId && task.fishMinutes) {
                      toggleTask(task.id, task.fishMinutes)
                      return
                    }
                    toggleDurationPicker(task.id, task.fishMinutes)
                  }}
                >
                  <i className="box" />
                </button>
                <span className="task-text">{task.text}</span>
                {task.completed && (
                  <button
                    type="button"
                    className="task-fish"
                    title="改一下这件事花了多久"
                    onClick={() => toggleDurationPicker(task.id, task.fishMinutes)}
                  >
                    {formatMinutesShort(task.fishMinutes ?? settings.defaultTaskFishMinutes)}
                  </button>
                )}
                {!isReadOnlyDate && (
                  <span className="task-tools">
                    <button
                      type="button"
                      className={hasBatchSchedule(task) ? 'task-tool is-on' : 'task-tool'}
                      aria-label={`为「${task.text}」设置重复`}
                      onClick={() => openBatchView(task.id)}
                    >
                      重复
                    </button>
                    <button
                      type="button"
                      className="task-tool"
                      aria-label={`删除「${task.text}」`}
                      onClick={() => deleteTask(task.id)}
                    >
                      删除
                    </button>
                  </span>
                )}
              </div>

              {durationTaskId === task.id && (
                <div className="task-duration">
                  {customEditing ? (
                    <>
                      <button
                        type="button"
                        className="dur-chip is-on"
                        aria-expanded
                        title="收起输入框"
                        onClick={() => setCustomEditing(false)}
                      >
                        自定义
                      </button>
                      <form
                        className="dur-custom"
                        onSubmit={(event) => {
                          event.preventDefault()
                          completeWithMinutes(task.id, Number(customMinutes), task.completed)
                        }}
                      >
                        <input
                          autoFocus
                          type="number"
                          min={1}
                          max={480}
                          inputMode="numeric"
                          placeholder="如 45"
                          aria-label="自定义时长，单位分钟"
                          value={customMinutes}
                          onChange={(event) => setCustomMinutes(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === 'Escape') {
                              setCustomEditing(false)
                              setCustomMinutes('')
                            }
                          }}
                        />
                        <span>分钟</span>
                        <button
                          type="submit"
                          className="dur-ok"
                          disabled={!(Number(customMinutes) > 0)}
                        >
                          好
                        </button>
                      </form>
                    </>
                  ) : (
                    <>
                      {DURATION_CHOICES.map((value) => (
                        <button
                          key={value}
                          type="button"
                          className="dur-chip"
                          onClick={() => completeWithMinutes(task.id, value, task.completed)}
                        >
                          {formatMinutesShort(value)}
                        </button>
                      ))}
                      <button
                        type="button"
                        className="dur-chip"
                        aria-expanded={false}
                        onClick={() => setCustomEditing(true)}
                      >
                        自定义
                      </button>
                    </>
                  )}
                  <button type="button" className="dur-cancel" onClick={closeDurationPicker}>
                    取消
                  </button>
                </div>
              )}
            </Fragment>
          ))}

          {isAdding ? (
            <form className="task-add" onSubmit={submitTask}>
              <input
                autoFocus
                type="text"
                value={newTask}
                placeholder="要做的下一件事…"
                onChange={(event) => setNewTask(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    setNewTask('')
                    setIsAdding(false)
                  }
                }}
              />
              <button type="submit">加</button>
              <button
                type="button"
                className="task-add-cancel"
                onClick={() => {
                  setNewTask('')
                  setIsAdding(false)
                }}
              >
                取消
              </button>
            </form>
          ) : (
            !isReadOnlyDate && (
              <button className="add-task" type="button" onClick={() => setIsAdding(true)}>
                ＋ 再加一件事
              </button>
            )
          )}
        </div>

        {isToday && selectedTasks.length > 0 && completedCount === selectedTasks.length && (
          <p className="all-done">
            <i aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8Z" />
                <path d="m19 16 .7 1.8L21.5 18.5l-1.8.7L19 21l-.7-1.8-1.8-.7 1.8-.7Z" />
              </svg>
            </i>
            今天都做完啦，安心去晒会儿太阳
          </p>
        )}
      </section>


      <div className="diary-row">
        <button className="diary-row-main" type="button" onClick={() => openDiaryDate(todayKey)}>
          <i className="heart" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21.2l7.8-7.7 1.1-1.1a5.5 5.5 0 0 0 0-7.8Z" />
            </svg>
          </i>
          <span>今天的日记</span>
          <span className="hint">
            {todayDiary ? `${todayDiary.content.trim().length} 字 · 点开继续写` : '还没写 · 记一句就够'}
          </span>
        </button>
        <button className="diary-row-all" type="button" onClick={openDiaryList} aria-label="全部日记">
          全部
        </button>
      </div>

      {error && <p className="error-message">{error}</p>}
    </>
  )
}
