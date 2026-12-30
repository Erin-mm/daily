export type TodoTask = {
  id: string
  text: string
  completed: boolean
  /** 勾完成时记下的真实耗时（分钟），用来算摸鱼 */
  fishMinutes?: number
  createdAt: string
  updatedAt?: string
  deletedAt?: string
  recurringRuleId?: string
}

export type TasksByDate = Record<string, TodoTask[]>

export type RecurringRule = {
  id: string
  taskId: string
  text: string
  weekdays: number[]
  reminderTime?: string
  /** 上次用的耗时，生成新一天的任务时作为默认 */
  fishMinutes?: number
  updatedAt?: string
}

export type FeatureSettings = {
  calendarEnabled: boolean
  diaryEnabled: boolean
}

export type GitHubSyncSettings = {
  enabled: boolean
  autoSyncEnabled: boolean
  owner: string
  repo: string
  branch: string
  basePath: string
  token: string
}

export type GitHubSyncStatus = {
  state: 'idle' | 'syncing' | 'success' | 'error'
  message: string
  lastSyncedAt?: string
}

export type AppData = {
  tasksByDate: TasksByDate
  recurringRules: RecurringRule[]
  featureSettings: FeatureSettings
}

export type DiariesByDate = Record<string, string>

export type DiarySyncData = {
  entries: DiariesByDate
  updatedAtByDate: Record<string, string>
  deletedAtByDate: Record<string, string>
}

export type AppTheme = 'mint' | 'native' | 'journal' | 'candy' | 'glass'

export type WorkSettings = {
  /** 界面风格，默认薄荷 */
  theme: AppTheme
  monthlySalary: number
  workStart: string
  workEnd: string
  overtimeStart: string
  lunchEnabled: boolean
  lunchMinutes: number
  lunchEnd: string
  compValidDays: number
  /** 勾完成时默认选中的耗时（分钟） */
  defaultTaskFishMinutes: number
  widgetEnabled: boolean
  widgetAlwaysOnTop: boolean
}

export type WorkDay = {
  dateKey: string
  clockInAt?: string
  clockOutAt?: string
  fishMinutes: number
  idleMinutes: number
  note?: string
  updatedAt: string
}

export type OvertimeEntry = {
  id: string
  dateKey: string
  minutes: number
  clockOutAt: string
  note?: string
  createdAt: string
  updatedAt: string
  deletedAt?: string
}

export type CompUse = {
  id: string
  dateKey: string
  minutes: number
  note?: string
  createdAt: string
  updatedAt: string
  deletedAt?: string
}

export type WorkData = {
  settings: WorkSettings
  days: Record<string, WorkDay>
  overtime: OvertimeEntry[]
  compUses: CompUse[]
  /** 设置最后一次修改时间，用于跨设备合并 */
  settingsUpdatedAt: string
}

export type UserProfile = {
  /** 显示名，留空时回落到默认称呼 */
  name: string
  /** 头像 dataURL，空串表示没设置 */
  avatar: string
  updatedAt: string
}

export type WeeklySnapshot = {
  available: boolean
  weekLabel: string
  mdPath: string
  mdContent: string
  rawPath: string
  rawContent: string
  generatedAt: string
  isCurrentWeek: boolean
  weeks: string[]
  configPath?: string
  projectNames?: string[]
  error?: string
}

export type WeeklyGenerateResult = {
  ok: boolean
  output: string
  mdPath?: string
}

export type WeeklyConfigFile = {
  path: string
  content: string
  config: Record<string, unknown> | null
  error?: string
}

export type WeeklyConfigSaveResult = {
  ok: boolean
  path?: string
  config?: Record<string, unknown>
  error?: string
}

export type WeeklyPromptFile = {
  path: string
  content: string
  error?: string
}

export type WeeklyPromptSaveResult = {
  ok: boolean
  path?: string
  error?: string
}

export type WeeklySchedule = {
  enabled: boolean
  weekday: number
  hour: number
  minute: number
  lastRunKey: string
}

export type AiKeyStatus = {
  configured: boolean
  tail: string
  error?: string
}

export type AiKeySaveResult = AiKeyStatus & {
  ok: boolean
  error?: string
}

export type DailyBackup = {
  format: 'daily-backup'
  version: 1 | 2
  exportedAt: string
  tasks: AppData
  diaries: DiarySyncData
  work?: WorkData
}

export type BackupDialogResult = {
  canceled: boolean
  filePath?: string
  data?: unknown
}

declare global {
  interface Window {
    todoStore?: {
      loadTasks: () => Promise<AppData>
      saveTasks: (data: AppData) => Promise<AppData>
      loadDiaries: () => Promise<DiarySyncData>
      saveDiaries: (diariesByDate: DiarySyncData | DiariesByDate) => Promise<DiarySyncData>
      exportBackup: (backup: DailyBackup) => Promise<BackupDialogResult>
      importBackup: () => Promise<BackupDialogResult>
      getAutoLaunch: () => Promise<boolean>
      setAutoLaunch: (enabled: boolean) => Promise<boolean>
      setDockBadge: (count: number) => Promise<void>
    }
    dailyDesktop?: {
      loadWork: () => Promise<WorkData>
      saveWork: (data: WorkData) => Promise<WorkData>
      onWorkChanged: (listener: (data: WorkData) => void) => () => void
      loadProfile: () => Promise<UserProfile>
      saveProfile: (data: UserProfile) => Promise<UserProfile>
      loadSyncSettings: () => Promise<GitHubSyncSettings | null>
      saveSyncSettings: (data: GitHubSyncSettings) => Promise<GitHubSyncSettings>
      onProfileChanged: (listener: (data: UserProfile) => void) => () => void
      openMainWindow: (options?: { view?: 'today' }) => Promise<boolean>
      onNavigate: (listener: (view: string) => void) => () => void
      closeWidget: () => Promise<void>
      getWidgetState: () => Promise<{ collapsed: boolean }>
      setWidgetCollapsed: (collapsed: boolean) => Promise<boolean>
      setWidgetVisible: (visible: boolean) => Promise<boolean>
      setWidgetAlwaysOnTop: (always: boolean) => Promise<boolean>
      exportOvertimeCsv: (csv: string) => Promise<BackupDialogResult>
      readWeekly: () => Promise<WeeklySnapshot>
      generateWeekly: () => Promise<WeeklyGenerateResult>
      loadWeeklyConfig: () => Promise<WeeklyConfigFile>
      saveWeeklyConfig: (content: string) => Promise<WeeklyConfigSaveResult>
      resetWeeklyConfig: () => Promise<WeeklyConfigFile>
      loadWeeklyPrompt: () => Promise<WeeklyPromptFile>
      saveWeeklyPrompt: (content: string) => Promise<WeeklyPromptSaveResult>
      resetWeeklyPrompt: () => Promise<WeeklyPromptFile>
      getWeeklySchedule: () => Promise<WeeklySchedule>
      saveWeeklySchedule: (data: WeeklySchedule) => Promise<WeeklySchedule>
      getAiKeyStatus: () => Promise<AiKeyStatus>
      saveAiKey: (key: string) => Promise<AiKeySaveResult>
      clearAiKey: () => Promise<AiKeyStatus>
      openPath: (target: string) => Promise<void>
      openUrl: (url: string) => Promise<void>
      copyText: (text: string) => Promise<void>
    }
  }
}
