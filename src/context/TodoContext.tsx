/* eslint-disable react-refresh/only-export-components */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react'
import { hasDiaryContent, normalizeDiarySyncData } from '../lib/diary'
import {
  hasGitHubSyncCredentials,
  loadGitHubSyncSettings,
  normalizeGitHubSyncSettings,
  pullGitHubData,
  pushGitHubData,
  saveGitHubSyncSettings,
} from '../lib/githubSync'
import { formatStoreError, loadDiaries, loadTasks, saveDiaries, saveTasks } from '../lib/store'
import { DEFAULT_PROFILE, loadProfile, normalizeProfile, saveProfile } from '../lib/profile'
import { mergeAppData, mergeDiarySyncData } from '../lib/syncMerge'
import { formatSelectedDateTitle, type HeaderTitle } from '../lib/format'
import { fromDateKey, getMonthDays, isPastDate, toDateKey } from '../lib/date'
import {
  applyRecurringRulesForDate,
  DEFAULT_REMINDER_TIME,
  getRecurringRuleForTask,
  RECURRING_SYNC_INTERVAL_MS,
} from '../lib/recurring'
import {
  createTask,
  DEFAULT_FEATURE_SETTINGS,
  normalizeAppData,
  pruneAppDataForStorage,
  pruneExpiredRecurringTasks,
  rollOverIncompleteTasks,
} from '../lib/tasks'
import {
  buildOvertimeCsv,
  createWorkData,
  getOvertimeMinutesAt,
  getShiftStats,
  sumTaskFishMinutes,
  mergeWorkData,
  normalizeWorkData,
  normalizeWorkSettings,
} from '../lib/work'
import { loadWork, saveWork } from '../lib/workStore'
import type {
  AppData,
  CompUse,
  DailyBackup,
  DiarySyncData,
  FeatureSettings,
  GitHubSyncSettings,
  GitHubSyncStatus,
  OvertimeEntry,
  RecurringRule,
  TasksByDate,
  TodoTask,
  UserProfile,
  WorkData,
  WorkDay,
  WorkSettings,
} from '../types/electron'

const DIARY_SAVE_DEBOUNCE_MS = 350
const WORK_SAVE_DEBOUNCE_MS = 400
const PROFILE_SAVE_DEBOUNCE_MS = 500
const GITHUB_SYNC_DEBOUNCE_MS = 5000

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

function prepareAppDataForToday(data: AppData, todayKey = toDateKey(new Date())): AppData {
  return {
    ...data,
    tasksByDate: applyRecurringRulesForDate(
      pruneExpiredRecurringTasks(rollOverIncompleteTasks(data.tasksByDate, todayKey), todayKey),
      data.recurringRules,
      todayKey,
    ),
  }
}

const isWidgetWindow =
  typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('widget')

function withDay(
  work: WorkData,
  dateKey: string,
  updater: (day: WorkDay) => WorkDay,
): WorkData {
  const base: WorkDay = work.days[dateKey] ?? {
    dateKey,
    fishMinutes: 0,
    idleMinutes: 0,
    updatedAt: new Date(0).toISOString(),
  }

  return {
    ...work,
    days: {
      ...work.days,
      [dateKey]: updater(base),
    },
  }
}

export type AppView = 'tasks' | 'calendar' | 'diary' | 'diaryList' | 'settings' | 'batch' | 'comp'
export type SettingsSection = 'basic' | 'appearance' | 'backup' | 'github' | 'weekly' | 'comp'

export type DiaryListEntry = {
  dateKey: string
  content: string
}

type NavigationSnapshot = {
  currentView: AppView
  selectedDate: string
  calendarMonth: Date
  batchTaskId: string | null
}

type BackupStatus = {
  state: 'idle' | 'success' | 'error'
  message: string
}

function isDailyBackup(value: unknown): value is DailyBackup {
  if (!value || typeof value !== 'object') {
    return false
  }

  const backup = value as Partial<DailyBackup>
  return (
    backup.format === 'daily-backup' &&
    (backup.version === 1 || backup.version === 2) &&
    Boolean(backup.tasks) &&
    Boolean(backup.diaries)
  )
}

type TodoContextValue = {
  currentView: AppView
  error: string
  todayKey: string
  selectedDate: string
  selectedTasks: TodoTask[]
  isReadOnlyDate: boolean
  batchTask: TodoTask | null
  batchRule: RecurringRule | null
  headerTitle: HeaderTitle
  completedCount: number
  progressPercent: number
  monthDays: (Date | null)[]
  calendarMonth: Date
  tasksByDate: TasksByDate
  todayCompletedCount: number
  todayFishMinutes: number
  recurringRules: RecurringRule[]
  newTask: string
  autoLaunchEnabled: boolean
  featureSettings: FeatureSettings
  githubSyncSettings: GitHubSyncSettings
  githubSyncStatus: GitHubSyncStatus
  backupStatus: BackupStatus
  setNewTask: (value: string) => void
  goToTasks: () => void
  goToCalendar: () => void
  goToDiary: () => void
  goToSettings: (section?: SettingsSection) => void
  settingsSection: SettingsSection | null
  setSettingsSection: (section: SettingsSection | null) => void
  selectedDiary: string
  diaryEntries: DiaryListEntry[]
  updateDiary: (content: string) => void
  hasSelectedDiary: boolean
  isDiaryReadOnly: boolean
  diaryError: string
  goBack: () => void
  goToToday: () => void
  goToComp: () => void
  openDiaryList: () => void
  openDiaryDate: (dateKey: string) => void
  openBatchView: (taskId: string) => void
  selectDate: (date: Date) => void
  moveMonth: (step: number) => void
  getCalendarDayIndicator: (dateKey: string) => 'complete' | 'future' | null
  handleAddTask: (event: FormEvent<HTMLFormElement>) => void
  toggleTask: (taskId: string, fishMinutes?: number) => void
  setTaskFishMinutes: (taskId: string, fishMinutes: number) => void
  deleteTask: (taskId: string) => void
  toggleBatchWeekday: (weekday: number) => void
  setBatchReminderTime: (time: string) => void
  handleAutoLaunchChange: (enabled: boolean) => void
  handleFeatureSettingChange: (setting: keyof FeatureSettings, enabled: boolean) => void
  handleGitHubSyncSettingChange: (
    setting: keyof GitHubSyncSettings,
    value: string | boolean,
  ) => void
  exportBackup: () => Promise<void>
  importBackup: () => Promise<void>
  syncGitHubNow: () => Promise<void>
  hasBatchSchedule: (task: TodoTask) => boolean
  work: WorkData
  isWorkLoaded: boolean
  profile: UserProfile
  updateProfile: (patch: { name?: string; avatar?: string }) => void
  updateWorkSettings: (patch: Partial<WorkSettings>) => void
  clockIn: () => void
  clockOut: () => void
  addOvertime: (input: { dateKey: string; hours: number; note?: string }) => void
  updateOvertime: (id: string, input: { dateKey: string; hours: number; note?: string }) => void
  deleteOvertime: (id: string) => void
  useCompTime: (minutes: number) => void
  undoCompUse: (id: string) => void
  exportOvertimeCsv: () => Promise<void>
}

const TodoContext = createContext<TodoContextValue | null>(null)
const EMPTY_TASKS: TodoTask[] = []

export function TodoProvider({
  children,
  syncEnabled = true,
}: {
  children: ReactNode
  syncEnabled?: boolean
}) {
  const [tasksByDate, setTasksByDate] = useState<TasksByDate>({})
  const [recurringRules, setRecurringRules] = useState<RecurringRule[]>([])
  const [todayKey, setTodayKey] = useState(() => toDateKey(new Date()))
  const [selectedDate, setSelectedDate] = useState(() => toDateKey(new Date()))
  const [calendarMonth, setCalendarMonth] = useState(() => fromDateKey(toDateKey(new Date())))
  const [newTask, setNewTask] = useState('')
  const [currentView, setCurrentView] = useState<AppView>('tasks')
  const [settingsSection, setSettingsSection] = useState<SettingsSection | null>(null)
  const [batchTaskId, setBatchTaskId] = useState<string | null>(null)
  const [autoLaunchEnabled, setAutoLaunchEnabled] = useState(false)
  const [featureSettings, setFeatureSettings] = useState<FeatureSettings>(DEFAULT_FEATURE_SETTINGS)
  const [githubSyncSettings, setGitHubSyncSettings] = useState<GitHubSyncSettings>(() =>
    normalizeGitHubSyncSettings(null),
  )
  const [githubSyncStatus, setGitHubSyncStatus] = useState<GitHubSyncStatus>({
    state: 'idle',
    message: '未开启同步',
  })
  const [backupStatus, setBackupStatus] = useState<BackupStatus>({
    state: 'idle',
    message: '可将全部任务和日记保存为本地备份',
  })
  const [githubSyncRetryTick, setGitHubSyncRetryTick] = useState(0)
  const [diarySyncData, setDiarySyncData] = useState<DiarySyncData>(() =>
    normalizeDiarySyncData(null),
  )
  const [isLoaded, setIsLoaded] = useState(false)
  const [isDiaryLoaded, setIsDiaryLoaded] = useState(false)
  const [work, setWork] = useState<WorkData>(() => createWorkData())
  const [isWorkLoaded, setIsWorkLoaded] = useState(false)
  const [profile, setProfile] = useState<UserProfile>(() => ({ ...DEFAULT_PROFILE }))
  const [isProfileLoaded, setIsProfileLoaded] = useState(false)
  const [error, setError] = useState('')
  const [diaryError, setDiaryError] = useState('')
  const navigationHistoryRef = useRef<NavigationSnapshot[]>([])
  const skipDiarySaveRef = useRef(true)
  const skipWorkSaveRef = useRef(true)
  const skipProfileSaveRef = useRef(true)
  const workRef = useRef(work)
  workRef.current = work
  const githubSyncSettingsRef = useRef(githubSyncSettings)
  githubSyncSettingsRef.current = githubSyncSettings
  const skipNextAutoSyncRef = useRef(false)
  const isGitHubSyncingRef = useRef(false)
  const hasQueuedGitHubSyncRef = useRef(false)

  const selectedTasks = (tasksByDate[selectedDate] ?? EMPTY_TASKS).filter((task) => !task.deletedAt)
  const todayCompletedCount = useMemo(
    () =>
      (tasksByDate[todayKey] ?? []).filter((task) => task.completed && !task.deletedAt).length,
    [tasksByDate, todayKey],
  )
  const todayFishMinutes = useMemo(
    () => sumTaskFishMinutes(tasksByDate[todayKey], work.settings),
    [tasksByDate, todayKey, work.settings],
  )
  const isReadOnlyDate = isPastDate(selectedDate)
  const batchTask = useMemo(
    () => selectedTasks.find((task) => task.id === batchTaskId) ?? null,
    [batchTaskId, selectedTasks],
  )
  const batchRule = useMemo(
    () => (batchTask ? getRecurringRuleForTask(batchTask, recurringRules) : undefined) ?? null,
    [batchTask, recurringRules],
  )
  const diariesByDate = diarySyncData.entries
  const selectedDiary = diariesByDate[selectedDate] ?? ''
  const diaryEntries = useMemo<DiaryListEntry[]>(
    () =>
      Object.entries(diariesByDate)
        .filter(([, content]) => hasDiaryContent(content))
        .sort(([dateA], [dateB]) => dateB.localeCompare(dateA))
        .map(([dateKey, content]) => ({ dateKey, content })),
    [diariesByDate],
  )
  const hasSelectedDiary = hasDiaryContent(diariesByDate[selectedDate])
  const isDiaryReadOnly = selectedDate > todayKey
  const headerTitle = useMemo(() => {
    if (currentView === 'comp') {
      return '调休明细'
    }

    if (currentView === 'settings') {
      return '设置'
    }

    if (currentView === 'calendar') {
      return '日历'
    }

    if (currentView === 'diary') {
      if (selectedDate === todayKey) {
        return '日记'
      }

      return formatSelectedDateTitle(selectedDate, todayKey)
    }

    if (currentView === 'diaryList') {
      return '日记列表'
    }

    if (currentView === 'batch') {
      return batchTask?.text ?? '批量重复'
    }

    return formatSelectedDateTitle(selectedDate, todayKey)
  }, [batchTask, currentView, selectedDate, todayKey])
  const completedCount = selectedTasks.filter((task) => task.completed).length
  const progressPercent = selectedTasks.length
    ? Math.round((completedCount / selectedTasks.length) * 100)
    : 0
  const monthDays = useMemo(() => getMonthDays(calendarMonth), [calendarMonth])

  useEffect(() => {
    let isMounted = true

    async function initializeData() {
      try {
        const syncSettings = await loadGitHubSyncSettings()
        const [storedTasks, autoLaunch, storedWork, storedProfile] = await Promise.all([
          loadTasks(),
          window.todoStore?.getAutoLaunch(),
          loadWork(),
          loadProfile(),
        ])
        const storedDiaries = normalizeDiarySyncData(await loadDiaries())

        let nextTasks = normalizeAppData(storedTasks)
        let nextDiarySync = storedDiaries
        let nextWork = normalizeWorkData(storedWork)
        const nextProfile = normalizeProfile(storedProfile)
        let nextSyncStatus: GitHubSyncStatus = syncSettings.enabled
          ? { state: 'idle', message: '等待同步' }
          : { state: 'idle', message: '未开启同步' }

        if (syncEnabled && hasGitHubSyncCredentials(syncSettings)) {
          try {
            nextSyncStatus = { state: 'syncing', message: '正在从 GitHub 拉取' }
            if (isMounted) {
              setGitHubSyncStatus(nextSyncStatus)
            }

            const remoteData = await pullGitHubData(syncSettings)

            nextTasks = mergeAppData(nextTasks, remoteData.tasks)
            nextTasks = prepareAppDataForToday(nextTasks)
            nextDiarySync = mergeDiarySyncData(nextDiarySync, remoteData.diaries)
            nextWork = mergeWorkData(nextWork, remoteData.work)

            await Promise.all([
              saveTasks(pruneAppDataForStorage(nextTasks)),
              saveDiaries(nextDiarySync),
              saveWork(nextWork),
            ])
            await pushGitHubData(syncSettings, {
              tasks: pruneAppDataForStorage(nextTasks),
              diaries: nextDiarySync,
              work: nextWork,
            })
            nextSyncStatus = {
              state: 'success',
              message: '已合并 GitHub 同步',
              lastSyncedAt: new Date().toISOString(),
            }
            skipNextAutoSyncRef.current = true
          } catch (syncError) {
            console.error(syncError)
            nextSyncStatus = {
              state: 'error',
              message: `GitHub 拉取失败：${getErrorMessage(syncError)}`,
            }
          }
        }

        nextTasks = prepareAppDataForToday(nextTasks)

        if (isMounted) {
          setGitHubSyncSettings(syncSettings)
          setGitHubSyncStatus(nextSyncStatus)
          setRecurringRules(nextTasks.recurringRules)
          setFeatureSettings(nextTasks.featureSettings)
          setTasksByDate(nextTasks.tasksByDate)
          setDiarySyncData(nextDiarySync)
          setWork(nextWork)
          setIsWorkLoaded(true)
          setProfile(nextProfile)
          setIsProfileLoaded(true)
          setDiaryError('')

          if (typeof autoLaunch === 'boolean') {
            setAutoLaunchEnabled(autoLaunch)
          }
        }
      } catch (loadError) {
        console.error(loadError)
        if (isMounted) {
          setIsWorkLoaded(true)
          setIsProfileLoaded(true)
        }
        setError(formatStoreError(loadError, 'load', 'tasks'))
      } finally {
        if (isMounted) {
          setIsLoaded(true)
          setIsDiaryLoaded(true)
        }
      }
    }

    initializeData()

    return () => {
      isMounted = false
    }
  }, [syncEnabled])

  useEffect(() => {
    if (!isLoaded) {
      return
    }

    async function persistTasks() {
      try {
        const payload = pruneAppDataForStorage({ tasksByDate, recurringRules, featureSettings })
        await saveTasks(payload)
        setError('')
      } catch (saveError) {
        console.error(saveError)
        setError(formatStoreError(saveError, 'save', 'tasks'))
      }
    }

    persistTasks()
  }, [featureSettings, isLoaded, recurringRules, tasksByDate])

  useEffect(() => {
    if (!isLoaded) {
      return
    }

    const todayTasks = tasksByDate[todayKey] ?? EMPTY_TASKS
    const pendingCount = todayTasks.filter((task) => !task.completed).length

    void window.todoStore?.setDockBadge(pendingCount)
  }, [isLoaded, tasksByDate, todayKey])

  useEffect(() => {
    if (!isLoaded) {
      return
    }

    function syncTodayTasks() {
      const today = toDateKey(new Date())
      if (today !== todayKey) {
        setTodayKey(today)
        // 跨天时若正停在昨天的「今天」页，自动跟到新的一天；正在翻看其他日期则保持不动
        setSelectedDate((current) => (current === todayKey ? today : current))
        setCalendarMonth(fromDateKey(today))
      }
      setTasksByDate((current) =>
        applyRecurringRulesForDate(
          rollOverIncompleteTasks(current, today),
          recurringRules,
          today,
        ),
      )
    }

    syncTodayTasks()
    const timer = window.setInterval(syncTodayTasks, RECURRING_SYNC_INTERVAL_MS)
    document.addEventListener('visibilitychange', syncTodayTasks)

    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', syncTodayTasks)
    }
  }, [isLoaded, recurringRules, todayKey])

  useEffect(() => {
    if (!isDiaryLoaded) {
      return
    }

    if (skipDiarySaveRef.current) {
      skipDiarySaveRef.current = false
      return
    }

    const timer = window.setTimeout(async () => {
      try {
        await saveDiaries(diarySyncData)
        setDiaryError('')
      } catch (saveError) {
        console.error(saveError)
        setDiaryError(formatStoreError(saveError, 'save', 'diary'))
      }
    }, DIARY_SAVE_DEBOUNCE_MS)

    return () => {
      window.clearTimeout(timer)
    }
  }, [diarySyncData, isDiaryLoaded])

  useEffect(() => {
    if (!isWorkLoaded) {
      return
    }

    if (skipWorkSaveRef.current) {
      skipWorkSaveRef.current = false
      return
    }

    const timer = window.setTimeout(() => {
      void saveWork(work).catch((saveError) => {
        console.error(saveError)
        setError(formatStoreError(saveError, 'save', 'tasks'))
      })
    }, WORK_SAVE_DEBOUNCE_MS)

    return () => {
      window.clearTimeout(timer)
    }
  }, [work, isWorkLoaded])

  useEffect(() => {
    if (!isProfileLoaded) {
      return
    }

    if (skipProfileSaveRef.current) {
      skipProfileSaveRef.current = false
      return
    }

    const timer = window.setTimeout(() => {
      void saveProfile(profile).catch((saveError) => {
        console.error(saveError)
        setError(formatStoreError(saveError, 'save', 'tasks'))
      })
    }, PROFILE_SAVE_DEBOUNCE_MS)

    return () => {
      window.clearTimeout(timer)
    }
  }, [profile, isProfileLoaded])

  useEffect(() => {
    if (!window.dailyDesktop?.onWorkChanged) {
      return
    }

    return window.dailyDesktop.onWorkChanged((remote) => {
      skipWorkSaveRef.current = true
      setWork((current) => mergeWorkData(current, remote))
    })
  }, [])

  useEffect(() => {
    if (!window.dailyDesktop?.onProfileChanged) {
      return
    }

    return window.dailyDesktop.onProfileChanged((remote) => {
      skipProfileSaveRef.current = true
      setProfile(normalizeProfile(remote))
    })
  }, [])

  useEffect(() => {
    if (!isWorkLoaded || !window.dailyDesktop?.setWidgetVisible || isWidgetWindow) {
      return
    }

    void window.dailyDesktop.setWidgetAlwaysOnTop(work.settings.widgetAlwaysOnTop)
    void window.dailyDesktop.setWidgetVisible(work.settings.widgetEnabled)
  }, [isWorkLoaded, work.settings.widgetAlwaysOnTop, work.settings.widgetEnabled])


  const pushCurrentDataToGitHub = useCallback(
    async (statusMessage: string) => {
      if (isGitHubSyncingRef.current) {
        hasQueuedGitHubSyncRef.current = true
        setGitHubSyncStatus((status) => ({
          ...status,
          state: 'syncing',
          message: '当前同步完成后会继续同步',
        }))
        window.setTimeout(() => {
          setGitHubSyncRetryTick((tick) => tick + 1)
        }, GITHUB_SYNC_DEBOUNCE_MS)
        return
      }

      isGitHubSyncingRef.current = true

      try {
        hasQueuedGitHubSyncRef.current = false
        setGitHubSyncStatus((status) => ({
          ...status,
          state: 'syncing',
          message: statusMessage,
        }))
        await pushGitHubData(githubSyncSettings, {
          tasks: pruneAppDataForStorage({ tasksByDate, recurringRules, featureSettings }),
          diaries: diarySyncData,
          work: workRef.current,
        })

        setGitHubSyncStatus({
          state: 'success',
          message: hasQueuedGitHubSyncRef.current ? '还有新内容等待同步' : '已自动同步到 GitHub',
          lastSyncedAt: new Date().toISOString(),
        })
      } catch (syncError) {
        console.error(syncError)
        setGitHubSyncStatus({
          state: 'error',
          message: `GitHub 同步失败：${getErrorMessage(syncError)}`,
        })
      } finally {
        isGitHubSyncingRef.current = false
      }
    },
    [diarySyncData, featureSettings, githubSyncSettings, recurringRules, tasksByDate],
  )

  const workSyncKey = useMemo(
    () =>
      JSON.stringify({
        settings: work.settings,
        settingsUpdatedAt: work.settingsUpdatedAt,
        overtime: work.overtime.map((entry) => [entry.id, entry.updatedAt]),
        compUses: work.compUses.map((entry) => [entry.id, entry.updatedAt]),
        days: Object.values(work.days).map((day) => [day.dateKey, day.clockInAt, day.clockOutAt]),
      }),
    [work],
  )

  useEffect(() => {
    if (
      !isLoaded ||
      !isDiaryLoaded ||
      !isWorkLoaded ||
      !syncEnabled ||
      !githubSyncSettings.autoSyncEnabled ||
      !hasGitHubSyncCredentials(githubSyncSettings)
    ) {
      return
    }

    if (skipNextAutoSyncRef.current) {
      skipNextAutoSyncRef.current = false
      return
    }

    setGitHubSyncStatus((status) =>
      status.state === 'syncing'
        ? status
        : { ...status, state: 'idle', message: '等待停笔后自动同步' },
    )

    const timer = window.setTimeout(async () => {
      await pushCurrentDataToGitHub('正在自动同步到 GitHub')
    }, GITHUB_SYNC_DEBOUNCE_MS)

    return () => {
      window.clearTimeout(timer)
    }
  }, [
    diarySyncData,
    featureSettings,
    githubSyncSettings,
    githubSyncRetryTick,
    isDiaryLoaded,
    isLoaded,
    isWorkLoaded,
    pushCurrentDataToGitHub,
    syncEnabled,
    workSyncKey,
  ])

  const updateDiary = useCallback(
    (content: string) => {
      if (selectedDate > todayKey) {
        return
      }

      const now = new Date().toISOString()
      setDiarySyncData((current) => {
        const entries = { ...current.entries }
        const updatedAtByDate = { ...current.updatedAtByDate }
        const deletedAtByDate = { ...current.deletedAtByDate }

        if (!content.trim()) {
          delete entries[selectedDate]
          delete updatedAtByDate[selectedDate]
          deletedAtByDate[selectedDate] = now
          return { entries, updatedAtByDate, deletedAtByDate }
        }

        entries[selectedDate] = content
        updatedAtByDate[selectedDate] = now
        delete deletedAtByDate[selectedDate]

        return { entries, updatedAtByDate, deletedAtByDate }
      })
    },
    [selectedDate, todayKey],
  )

  const updateSelectedTasks = useCallback(
    (updater: (tasks: TodoTask[]) => TodoTask[]) => {
      setTasksByDate((current) => ({
        ...current,
        [selectedDate]: updater(current[selectedDate] ?? []),
      }))
    },
    [selectedDate],
  )

  const updateWorkSettings = useCallback((patch: Partial<WorkSettings>) => {
    setWork((current) => ({
      ...current,
      settings: normalizeWorkSettings({ ...current.settings, ...patch }),
      settingsUpdatedAt: new Date().toISOString(),
    }))
  }, [])

  const updateProfile = useCallback((patch: { name?: string; avatar?: string }) => {
    setProfile((current) => ({
      ...current,
      ...patch,
      updatedAt: new Date().toISOString(),
    }))
  }, [])

  const clockIn = useCallback(() => {
    const now = new Date()
    const dateKey = toDateKey(now)

    setWork((current) => {
      const day = current.days[dateKey]
      if (day?.clockInAt && !day.clockOutAt) {
        return current
      }

      return withDay(current, dateKey, (base) => ({
        ...base,
        clockInAt: now.toISOString(),
        clockOutAt: undefined,
        updatedAt: now.toISOString(),
      }))
    })
  }, [])

  const clockOut = useCallback(() => {
    const now = new Date()
    const dateKey = toDateKey(now)

    setWork((current) => {
      const day = current.days[dateKey]
      if (day?.clockOutAt) {
        return current
      }

      const stats = getShiftStats(current, now)
      if (!stats.clockInAt) {
        return current
      }

      const overtimeMinutes = getOvertimeMinutesAt(now, current.settings)
      const next = withDay(current, dateKey, (base) => ({
        ...base,
        clockInAt: base.clockInAt ?? stats.clockInAt?.toISOString(),
        clockOutAt: now.toISOString(),
        updatedAt: now.toISOString(),
      }))

      if (overtimeMinutes <= 0) {
        return next
      }

      const id = `ot-${dateKey}`
      if (next.overtime.some((entry) => entry.id === id && !entry.deletedAt)) {
        return next
      }

      const entry: OvertimeEntry = {
        id,
        dateKey,
        minutes: overtimeMinutes,
        clockOutAt: now.toISOString(),
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      }

      return { ...next, overtime: [...next.overtime, entry] }
    })

  }, [])

  const addOvertime = useCallback(
    (input: { dateKey: string; hours: number; note?: string }) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(input.dateKey) || !Number.isFinite(input.hours)) {
        return
      }

      const minutes = Math.round(input.hours * 60)
      if (minutes <= 0) {
        return
      }

      const now = new Date()
      const clockOutAt = new Date(`${input.dateKey}T17:00:00`)
      clockOutAt.setMinutes(clockOutAt.getMinutes() + minutes)

      setWork((current) => ({
        ...current,
        overtime: [
          ...current.overtime,
          {
            id: crypto.randomUUID(),
            dateKey: input.dateKey,
            minutes,
            clockOutAt: clockOutAt.toISOString(),
            ...(input.note?.trim() ? { note: input.note.trim() } : {}),
            createdAt: now.toISOString(),
            updatedAt: now.toISOString(),
          },
        ],
      }))
    },
    [],
  )

  const updateOvertime = useCallback(
    (id: string, input: { dateKey: string; hours: number; note?: string }) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(input.dateKey) || !Number.isFinite(input.hours)) {
        return
      }

      const minutes = Math.round(input.hours * 60)
      if (minutes <= 0) {
        return
      }

      const clockOutAt = new Date(`${input.dateKey}T17:00:00`)
      clockOutAt.setMinutes(clockOutAt.getMinutes() + minutes)
      const updatedAt = new Date().toISOString()

      setWork((current) => ({
        ...current,
        overtime: current.overtime.map((entry) => {
          if (entry.id !== id || entry.deletedAt) {
            return entry
          }
          const next = {
            ...entry,
            dateKey: input.dateKey,
            minutes,
            clockOutAt: clockOutAt.toISOString(),
            updatedAt,
          }
          if (input.note?.trim()) {
            next.note = input.note.trim()
          } else {
            delete next.note
          }
          return next
        }),
      }))
    },
    [],
  )

  const deleteOvertime = useCallback((id: string) => {
    const now = new Date().toISOString()
    setWork((current) => ({
      ...current,
      overtime: current.overtime.map((entry) =>
        entry.id === id && !entry.deletedAt
          ? { ...entry, deletedAt: now, updatedAt: now }
          : entry,
      ),
    }))
  }, [])

  const useCompTime = useCallback((minutes: number) => {
    if (!Number.isFinite(minutes) || minutes <= 0) {
      return
    }

    const now = new Date()
    const entry: CompUse = {
      id: crypto.randomUUID(),
      dateKey: toDateKey(now),
      minutes: Math.round(minutes),
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    }

    setWork((current) => ({ ...current, compUses: [...current.compUses, entry] }))
  }, [])

  const undoCompUse = useCallback((id: string) => {
    const now = new Date().toISOString()
    setWork((current) => ({
      ...current,
      compUses: current.compUses.map((entry) =>
        entry.id === id && !entry.deletedAt
          ? { ...entry, deletedAt: now, updatedAt: now }
          : entry,
      ),
    }))
  }, [])

  const exportOvertimeCsv = useCallback(async () => {
    const csv = buildOvertimeCsv(workRef.current)

    if (!window.dailyDesktop?.exportOvertimeCsv) {
      setError('当前环境不支持导出 CSV')
      return
    }

    try {
      await window.dailyDesktop.exportOvertimeCsv(csv)
      setError('')
    } catch (exportError) {
      console.error(exportError)
      setError(`导出加班记录失败：${getErrorMessage(exportError)}`)
    }
  }, [])

  const getNavigationSnapshot = useCallback(
    (): NavigationSnapshot => ({
      currentView,
      selectedDate,
      calendarMonth,
      batchTaskId,
    }),
    [batchTaskId, calendarMonth, currentView, selectedDate],
  )

  const pushNavigationSnapshot = useCallback(() => {
    navigationHistoryRef.current.push(getNavigationSnapshot())
  }, [getNavigationSnapshot])

  const goToTasks = useCallback(() => {
    pushNavigationSnapshot()
    setBatchTaskId(null)
    setCurrentView('tasks')
  }, [pushNavigationSnapshot])

  const goToCalendar = useCallback(() => {
    if (featureSettings.calendarEnabled) {
      pushNavigationSnapshot()
      setCurrentView('calendar')
    }
  }, [featureSettings.calendarEnabled, pushNavigationSnapshot])
  const goToDiary = useCallback(() => {
    if (featureSettings.diaryEnabled) {
      pushNavigationSnapshot()
      setCurrentView('diary')
    }
  }, [featureSettings.diaryEnabled, pushNavigationSnapshot])
  const goToSettings = useCallback(
    (section?: SettingsSection) => {
      pushNavigationSnapshot()
      setSettingsSection(section ?? null)
      setCurrentView('settings')
    },
    [pushNavigationSnapshot],
  )

  const goBack = useCallback(() => {
    if (currentView === 'settings' && settingsSection) {
      setSettingsSection(null)
      return
    }
    setSettingsSection(null)
    if ((currentView === 'diary' || currentView === 'diaryList') && isDiaryLoaded) {
      void saveDiaries(diarySyncData)
        .then(() => setDiaryError(''))
        .catch((saveError) => {
          console.error(saveError)
          setDiaryError(formatStoreError(saveError, 'save', 'diary'))
        })
    }

    const previousState = navigationHistoryRef.current.pop()

    if (previousState) {
      setSelectedDate(previousState.selectedDate)
      setCalendarMonth(previousState.calendarMonth)
      setBatchTaskId(previousState.batchTaskId)
      setCurrentView(previousState.currentView)
      return
    }

    setBatchTaskId(null)
    setCurrentView('tasks')
  }, [currentView, diarySyncData, isDiaryLoaded, settingsSection])

  const openBatchView = useCallback((taskId: string) => {
    pushNavigationSnapshot()
    setBatchTaskId(taskId)
    setCurrentView('batch')
  }, [pushNavigationSnapshot])

  const goToToday = useCallback(() => {
    const today = new Date()
    navigationHistoryRef.current = []
    setSelectedDate(todayKey)
    setCalendarMonth(new Date(today.getFullYear(), today.getMonth(), 1))
    setBatchTaskId(null)
    setCurrentView('tasks')
  }, [todayKey])

  const goToComp = useCallback(() => {
    pushNavigationSnapshot()
    setCurrentView('comp')
  }, [pushNavigationSnapshot])

  const openDiaryList = useCallback(() => {
    if (featureSettings.diaryEnabled) {
      pushNavigationSnapshot()
      setCurrentView('diaryList')
    }
  }, [featureSettings.diaryEnabled, pushNavigationSnapshot])

  const openDiaryDate = useCallback((dateKey: string) => {
    const date = fromDateKey(dateKey)
    if (featureSettings.diaryEnabled) {
      pushNavigationSnapshot()
    }
    setSelectedDate(dateKey)
    setCalendarMonth(new Date(date.getFullYear(), date.getMonth(), 1))
    if (featureSettings.diaryEnabled) {
      setCurrentView('diary')
    }
  }, [featureSettings.diaryEnabled, pushNavigationSnapshot])

  const selectDate = useCallback((date: Date) => {
    pushNavigationSnapshot()
    setSelectedDate(toDateKey(date))
    setCalendarMonth(new Date(date.getFullYear(), date.getMonth(), 1))
    setCurrentView('tasks')
  }, [pushNavigationSnapshot])

  const moveMonth = useCallback((step: number) => {
    setCalendarMonth(
      (current) => new Date(current.getFullYear(), current.getMonth() + step, 1),
    )
  }, [])

  const getCalendarDayIndicator = useCallback(
    (dateKey: string): 'complete' | 'future' | null => {
      const dayTasks = (tasksByDate[dateKey] ?? []).filter((task) => !task.deletedAt)

      if (dayTasks.length === 0) {
        return null
      }

      if (dayTasks.every((task) => task.completed)) {
        return 'complete'
      }

      if (dateKey > todayKey) {
        return 'future'
      }

      return null
    },
    [tasksByDate, todayKey],
  )

  const handleAddTask = useCallback(
    (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault()

      const text = newTask.trim()
      if (!text) {
        return
      }

      updateSelectedTasks((tasks) => [createTask(text), ...tasks])
      setNewTask('')
    },
    [newTask, updateSelectedTasks],
  )

  const toggleTask = useCallback(
    (taskId: string, fishMinutes?: number) => {
      const now = new Date().toISOString()
      const task = tasksByDate[selectedDate]?.find((item) => item.id === taskId)
      const minutes = fishMinutes != null && fishMinutes > 0 ? Math.round(fishMinutes) : undefined

      updateSelectedTasks((tasks) =>
        tasks.map((item) => {
          if (item.id !== taskId) {
            return item
          }

          if (item.completed) {
            return { ...item, completed: false, updatedAt: now }
          }

          const next: TodoTask = { ...item, completed: true, updatedAt: now }
          if (minutes) {
            next.fishMinutes = minutes
          }
          return next
        }),
      )

      // 重复任务记住这次的耗时，明天生成时默认沿用
      if (minutes && task?.recurringRuleId) {
        setRecurringRules((rules) =>
          rules.map((rule) =>
            rule.id === task.recurringRuleId
              ? { ...rule, fishMinutes: minutes, updatedAt: now }
              : rule,
          ),
        )
      }
    },
    [selectedDate, tasksByDate, updateSelectedTasks],
  )

  const setTaskFishMinutes = useCallback(
    (taskId: string, fishMinutes: number) => {
      if (!Number.isFinite(fishMinutes) || fishMinutes <= 0) {
        return
      }

      const now = new Date().toISOString()
      const minutes = Math.min(480, Math.round(fishMinutes))
      const task = tasksByDate[selectedDate]?.find((item) => item.id === taskId)

      updateSelectedTasks((tasks) =>
        tasks.map((item) =>
          item.id === taskId ? { ...item, fishMinutes: minutes, updatedAt: now } : item,
        ),
      )

      if (task?.recurringRuleId) {
        setRecurringRules((rules) =>
          rules.map((rule) =>
            rule.id === task.recurringRuleId
              ? { ...rule, fishMinutes: minutes, updatedAt: now }
              : rule,
          ),
        )
      }
    },
    [selectedDate, tasksByDate, updateSelectedTasks],
  )

  const deleteTask = useCallback(
    (taskId: string) => {
      const now = new Date().toISOString()
      const task = tasksByDate[selectedDate]?.find((item) => item.id === taskId)
      if (!task) {
        return
      }
      updateSelectedTasks((tasks) =>
        tasks.map((item) =>
          item.id === taskId ? { ...item, deletedAt: now, updatedAt: now } : item,
        ),
      )
      if (task.recurringRuleId) {
        setRecurringRules((rules) => rules.filter((rule) => rule.taskId !== taskId))
      }
    },
    [selectedDate, tasksByDate, updateSelectedTasks],
  )

  const updateBatchWeekdays = useCallback(
    (nextWeekdays: number[]) => {
      if (!batchTask) {
        return
      }

      const now = new Date().toISOString()
      const existingRule = recurringRules.find((rule) => rule.taskId === batchTask.id)
      let nextRules: RecurringRule[]
      let linkedRuleId: string | undefined

      if (nextWeekdays.length === 0) {
        nextRules = existingRule
          ? recurringRules.filter((rule) => rule.id !== existingRule.id)
          : recurringRules
        linkedRuleId = undefined
      } else if (!existingRule) {
        linkedRuleId = crypto.randomUUID()
        nextRules = [
          ...recurringRules,
          {
            id: linkedRuleId,
            taskId: batchTask.id,
            text: batchTask.text,
            weekdays: nextWeekdays,
            reminderTime: DEFAULT_REMINDER_TIME,
            updatedAt: now,
          },
        ]
      } else {
        linkedRuleId = existingRule.id
        nextRules = recurringRules.map((rule) =>
          rule.id === existingRule.id
            ? {
                ...rule,
                weekdays: nextWeekdays,
                reminderTime: rule.reminderTime ?? DEFAULT_REMINDER_TIME,
                updatedAt: now,
              }
            : rule,
        )
      }

      setRecurringRules(nextRules)

      updateSelectedTasks((tasks) =>
        tasks.map((task) => {
          if (task.id !== batchTask.id) {
            return task
          }

          if (!linkedRuleId) {
            const rest: TodoTask = { ...task }
            delete rest.recurringRuleId
            return { ...rest, updatedAt: now }
          }

          return { ...task, recurringRuleId: linkedRuleId, updatedAt: now }
        }),
      )

      if (linkedRuleId) {
        setTasksByDate((current) =>
          applyRecurringRulesForDate(current, nextRules, toDateKey(new Date())),
        )
      }
    },
    [batchTask, recurringRules, updateSelectedTasks],
  )

  const toggleBatchWeekday = useCallback(
    (weekday: number) => {
      const selectedWeekdays = batchRule?.weekdays ?? []
      const nextWeekdays = selectedWeekdays.includes(weekday)
        ? selectedWeekdays.filter((value) => value !== weekday)
        : [...selectedWeekdays, weekday]

      updateBatchWeekdays(nextWeekdays)
    },
    [batchRule, updateBatchWeekdays],
  )

  const setBatchReminderTime = useCallback(
    (time: string) => {
      if (!batchTask || !/^\d{2}:\d{2}$/.test(time)) {
        return
      }

      const now = new Date().toISOString()
      const existingRule = getRecurringRuleForTask(batchTask, recurringRules)
      if (!existingRule) {
        return
      }

      setRecurringRules((rules) =>
        rules.map((rule) =>
          rule.id === existingRule.id ? { ...rule, reminderTime: time, updatedAt: now } : rule,
        ),
      )
    },
    [batchTask, recurringRules],
  )

  const handleAutoLaunchChange = useCallback(async (enabled: boolean) => {
    setAutoLaunchEnabled(enabled)

    try {
      const confirmedEnabled = await window.todoStore?.setAutoLaunch(enabled)
      setAutoLaunchEnabled(Boolean(confirmedEnabled))
      setError('')
    } catch (settingsError) {
      console.error(settingsError)
      setAutoLaunchEnabled(!enabled)
      setError('开机自启动设置失败，请稍后再试。')
    }
  }, [])

  const handleFeatureSettingChange = useCallback(
    (setting: keyof FeatureSettings, enabled: boolean) => {
      setFeatureSettings((settings) => ({
        ...settings,
        [setting]: enabled,
      }))

      if (!enabled && setting === 'calendarEnabled' && currentView === 'calendar') {
        setCurrentView('tasks')
      }

      if (
        !enabled &&
        setting === 'diaryEnabled' &&
        (currentView === 'diary' || currentView === 'diaryList')
      ) {
        setCurrentView('tasks')
      }
    },
    [currentView],
  )

  const handleGitHubSyncSettingChange = useCallback(
    (setting: keyof GitHubSyncSettings, value: string | boolean) => {
      const next = normalizeGitHubSyncSettings({
        ...githubSyncSettingsRef.current,
        [setting]: value,
      })

      githubSyncSettingsRef.current = next
      setGitHubSyncSettings(next)
      setGitHubSyncStatus(
        next.enabled
          ? { state: 'idle', message: '等待同步' }
          : { state: 'idle', message: '未开启同步' },
      )

      void saveGitHubSyncSettings(next).catch((error) => {
        console.error('保存同步设置失败:', error)
      })
    },
    [],
  )

  const exportBackup = useCallback(async () => {
    if (!window.todoStore?.exportBackup) {
      setBackupStatus({ state: 'error', message: '当前环境不支持导出备份' })
      return
    }

    try {
      setBackupStatus({ state: 'idle', message: '正在准备备份…' })
      const backup: DailyBackup = {
        format: 'daily-backup',
        version: 2,
        exportedAt: new Date().toISOString(),
        tasks: pruneAppDataForStorage({ tasksByDate, recurringRules, featureSettings }),
        diaries: diarySyncData,
        work,
      }
      const result = await window.todoStore.exportBackup(backup)

      setBackupStatus(
        result.canceled
          ? { state: 'idle', message: '已取消导出' }
          : { state: 'success', message: '备份已导出' },
      )
    } catch (backupError) {
      console.error(backupError)
      setBackupStatus({
        state: 'error',
        message: `导出失败：${getErrorMessage(backupError)}`,
      })
    }
  }, [diarySyncData, featureSettings, recurringRules, tasksByDate])

  const importBackup = useCallback(async () => {
    if (!window.todoStore?.importBackup) {
      setBackupStatus({ state: 'error', message: '当前环境不支持导入备份' })
      return
    }

    const confirmed = window.confirm('导入备份会覆盖当前本机的任务、日记和工时记录，是否继续？')
    if (!confirmed) {
      return
    }

    try {
      setBackupStatus({ state: 'idle', message: '正在读取备份…' })
      const result = await window.todoStore.importBackup()
      if (result.canceled) {
        setBackupStatus({ state: 'idle', message: '已取消导入' })
        return
      }

      if (!isDailyBackup(result.data)) {
        throw new Error('这不是有效的 Daily 备份文件')
      }

      const importedPayload = prepareAppDataForToday(normalizeAppData(result.data.tasks))
      const importedDiaries = normalizeDiarySyncData(result.data.diaries)
      const importedWork = result.data.work ? normalizeWorkData(result.data.work) : workRef.current

      await Promise.all([
        saveTasks(importedPayload),
        saveDiaries(importedDiaries),
        saveWork(importedWork),
      ])

      skipDiarySaveRef.current = true
      skipWorkSaveRef.current = true
      skipNextAutoSyncRef.current = true
      setTasksByDate(importedPayload.tasksByDate)
      setRecurringRules(importedPayload.recurringRules)
      setFeatureSettings(importedPayload.featureSettings)
      setDiarySyncData(importedDiaries)
      setWork(importedWork)
      setError('')
      setDiaryError('')
      setBackupStatus({ state: 'success', message: '备份已导入' })
    } catch (backupError) {
      console.error(backupError)
      setBackupStatus({
        state: 'error',
        message: `导入失败：${getErrorMessage(backupError)}`,
      })
    }
  }, [])

  const performGitHubSync = useCallback(async () => {
    if (!hasGitHubSyncCredentials(githubSyncSettings)) {
      setGitHubSyncStatus({
        state: 'error',
        message: '请先填写完整的 GitHub 同步设置',
      })
      return
    }

    if (isGitHubSyncingRef.current) {
      hasQueuedGitHubSyncRef.current = true
      setGitHubSyncStatus((status) => ({
        ...status,
        state: 'syncing',
        message: '已有同步正在进行，稍后会继续同步',
      }))
      window.setTimeout(() => {
        setGitHubSyncRetryTick((tick) => tick + 1)
      }, GITHUB_SYNC_DEBOUNCE_MS)
      return
    }

    isGitHubSyncingRef.current = true
    try {
      setGitHubSyncStatus({ state: 'syncing', message: '正在和 GitHub 同步' })

      const remoteData = await pullGitHubData(githubSyncSettings)
      const nextTasks = mergeAppData(
        { tasksByDate, recurringRules, featureSettings },
        remoteData.tasks,
      )
      const nextDiarySync = mergeDiarySyncData(diarySyncData, remoteData.diaries)
      const nextWork = mergeWorkData(work, remoteData.work)
      const syncedPayload = prepareAppDataForToday(nextTasks)

      skipNextAutoSyncRef.current = true
      skipWorkSaveRef.current = true
      setTasksByDate(syncedPayload.tasksByDate)
      setRecurringRules(nextTasks.recurringRules)
      setFeatureSettings(nextTasks.featureSettings)
      setDiarySyncData(nextDiarySync)
      setWork(nextWork)

      await Promise.all([
        saveTasks(syncedPayload),
        saveDiaries(nextDiarySync),
        saveWork(nextWork),
      ])
      await pushGitHubData(githubSyncSettings, {
        tasks: syncedPayload,
        diaries: nextDiarySync,
        work: nextWork,
      })

      setGitHubSyncStatus({
        state: 'success',
        message: '已和 GitHub 同步',
        lastSyncedAt: new Date().toISOString(),
      })
    } catch (syncError) {
      console.error(syncError)
      setGitHubSyncStatus({
        state: 'error',
        message: `GitHub 同步失败：${getErrorMessage(syncError)}`,
      })
    } finally {
      isGitHubSyncingRef.current = false
    }
  }, [
    diarySyncData,
    featureSettings,
    githubSyncSettings,
    recurringRules,
    tasksByDate,
    work,
  ])

  // 同步期间无论按钮抢焦点还是状态文案撑高布局，都把滚动位置原样还回去，避免页面「往上飞」。
  const syncGitHubNow = useCallback(async () => {
    const scroller = document.querySelector<HTMLElement>('.win-body')
    const savedTop = scroller?.scrollTop

    try {
      await performGitHubSync()
    } finally {
      if (scroller && savedTop != null) {
        window.requestAnimationFrame(() => {
          scroller.scrollTop = savedTop
        })
      }
    }
  }, [performGitHubSync])

  const hasBatchScheduleForTask = useCallback(
    (task: TodoTask) => {
      const rule = getRecurringRuleForTask(task, recurringRules)
      return rule != null && rule.weekdays.length > 0
    },
    [recurringRules],
  )

  const value = useMemo<TodoContextValue>(
    () => ({
      currentView,
      error,
      todayKey,
      selectedDate,
      selectedTasks,
      isReadOnlyDate,
      batchTask,
      batchRule,
      headerTitle,
      completedCount,
      progressPercent,
      monthDays,
      calendarMonth,
      tasksByDate,
      todayCompletedCount,
      todayFishMinutes,
      recurringRules,
      newTask,
      autoLaunchEnabled,
      featureSettings,
      githubSyncSettings,
      githubSyncStatus,
      backupStatus,
      setNewTask,
      goToTasks,
      goToCalendar,
      goToDiary,
      goToSettings,
      settingsSection,
      setSettingsSection,
      goBack,
      goToToday,
      goToComp,
      selectedDiary,
      diaryEntries,
      updateDiary,
      hasSelectedDiary,
      isDiaryReadOnly,
      diaryError,
      openDiaryList,
      openDiaryDate,
      openBatchView,
      selectDate,
      moveMonth,
      getCalendarDayIndicator,
      handleAddTask,
      toggleTask,
      setTaskFishMinutes,
      deleteTask,
      toggleBatchWeekday,
      setBatchReminderTime,
      handleAutoLaunchChange,
      handleFeatureSettingChange,
      handleGitHubSyncSettingChange,
      exportBackup,
      importBackup,
      syncGitHubNow,
      hasBatchSchedule: hasBatchScheduleForTask,
      work,
      isWorkLoaded,
      updateWorkSettings,
      clockIn,
      clockOut,
      addOvertime,
      updateOvertime,
      deleteOvertime,
      useCompTime,
      undoCompUse,
      exportOvertimeCsv,
      profile,
      updateProfile,
    }),
    [
      autoLaunchEnabled,
      batchRule,
      batchTask,
      backupStatus,
      calendarMonth,
      completedCount,
      currentView,
      diaryEntries,
      error,
      featureSettings,
      getCalendarDayIndicator,
      goBack,
      diaryError,
      goToCalendar,
      goToDiary,
      goToSettings,
      goToTasks,
      goToToday,
      handleAddTask,
      handleAutoLaunchChange,
      handleFeatureSettingChange,
      handleGitHubSyncSettingChange,
      exportBackup,
      importBackup,
      hasBatchScheduleForTask,
      headerTitle,
      githubSyncSettings,
      githubSyncStatus,
      isReadOnlyDate,
      monthDays,
      moveMonth,
      newTask,
      openDiaryList,
      openDiaryDate,
      openBatchView,
      progressPercent,
      recurringRules,
      selectDate,
      selectedDate,
      selectedTasks,
      settingsSection,
      setSettingsSection,
      tasksByDate,
      todayCompletedCount,
      todayFishMinutes,
      hasSelectedDiary,
      isDiaryReadOnly,
      selectedDiary,
      todayKey,
      toggleBatchWeekday,
      setBatchReminderTime,
      syncGitHubNow,
      updateDiary,
      toggleTask,
      setTaskFishMinutes,
      deleteTask,
      work,
      isWorkLoaded,
      updateWorkSettings,
      clockIn,
      clockOut,
      addOvertime,
      updateOvertime,
      deleteOvertime,
      useCompTime,
      undoCompUse,
      exportOvertimeCsv,
      profile,
      updateProfile,
    ],
  )

  return <TodoContext.Provider value={value}>{children}</TodoContext.Provider>
}

export function useTodo() {
  const context = useContext(TodoContext)
  if (!context) {
    throw new Error('useTodo must be used within TodoProvider')
  }

  return context
}
