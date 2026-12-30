import { daysBetween, fromDateKey, toDateKey } from './date'
import type {
  AppTheme,
  CompUse,
  OvertimeEntry,
  WorkData,
  WorkDay,
  WorkSettings,
} from '../types/electron'

const MINUTE = 60 * 1000
const MONTHLY_WORK_DAYS = 21.75
const HOURS_PER_DAY = 8

export const APP_THEMES: AppTheme[] = ['mint', 'native', 'journal', 'candy', 'glass']

export const DEFAULT_WORK_SETTINGS: WorkSettings = {
  theme: 'mint',
  monthlySalary: 12000,
  workStart: '09:00',
  workEnd: '17:00',
  overtimeStart: '19:00',
  lunchEnabled: true,
  lunchMinutes: 60,
  lunchEnd: '13:00',
  compValidDays: 90,
  defaultTaskFishMinutes: 1,
  widgetEnabled: true,
  widgetAlwaysOnTop: false,
}

export const FISH_BADGES: { max: number; label: string }[] = [
  { max: 5, label: '装忙中' },
  { max: 15, label: '带薪喝水' },
  { max: 30, label: '工位观光客' },
  { max: 50, label: '精神已下班' },
  { max: 70, label: '电脑在加班' },
  { max: 85, label: '公司养我' },
  { max: 100, label: '带薪养老' },
]

export function createWorkData(): WorkData {
  return {
    settings: { ...DEFAULT_WORK_SETTINGS },
    days: {},
    overtime: [],
    compUses: [],
    settingsUpdatedAt: '',
  }
}

function clampNumber(value: unknown, fallback: number, min: number, max: number) {
  const numeric = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(numeric)) {
    return fallback
  }

  return Math.min(max, Math.max(min, numeric))
}

function normalizeTime(value: unknown, fallback: string) {
  return typeof value === 'string' && /^\d{2}:\d{2}$/.test(value) ? value : fallback
}

export function normalizeWorkSettings(raw: unknown): WorkSettings {
  const settings = (raw && typeof raw === 'object' ? raw : {}) as Partial<WorkSettings>

  return {
    theme: APP_THEMES.includes(settings.theme as AppTheme)
      ? (settings.theme as AppTheme)
      : DEFAULT_WORK_SETTINGS.theme,
    monthlySalary: Math.round(clampNumber(settings.monthlySalary, DEFAULT_WORK_SETTINGS.monthlySalary, 0, 10_000_000)),
    workStart: normalizeTime(settings.workStart, DEFAULT_WORK_SETTINGS.workStart),
    workEnd: normalizeTime(settings.workEnd, DEFAULT_WORK_SETTINGS.workEnd),
    overtimeStart: normalizeTime(settings.overtimeStart, DEFAULT_WORK_SETTINGS.overtimeStart),
    lunchEnabled:
      typeof settings.lunchEnabled === 'boolean'
        ? settings.lunchEnabled
        : DEFAULT_WORK_SETTINGS.lunchEnabled,
    lunchMinutes: Math.round(
      clampNumber(settings.lunchMinutes, DEFAULT_WORK_SETTINGS.lunchMinutes, 0, 240),
    ),
    lunchEnd: normalizeTime(settings.lunchEnd, DEFAULT_WORK_SETTINGS.lunchEnd),
    compValidDays: Math.round(
      clampNumber(settings.compValidDays, DEFAULT_WORK_SETTINGS.compValidDays, 1, 3650),
    ),
    defaultTaskFishMinutes: Math.round(
      clampNumber(
        settings.defaultTaskFishMinutes,
        DEFAULT_WORK_SETTINGS.defaultTaskFishMinutes,
        1,
        480,
      ),
    ),
    widgetEnabled:
      typeof settings.widgetEnabled === 'boolean'
        ? settings.widgetEnabled
        : DEFAULT_WORK_SETTINGS.widgetEnabled,
    widgetAlwaysOnTop:
      typeof settings.widgetAlwaysOnTop === 'boolean'
        ? settings.widgetAlwaysOnTop
        : DEFAULT_WORK_SETTINGS.widgetAlwaysOnTop,
  }
}

function normalizeTimestamp(value: unknown) {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : ''
}

function normalizeDay(dateKey: string, raw: unknown): WorkDay | null {
  if (!raw || typeof raw !== 'object') {
    return null
  }

  const day = raw as Partial<WorkDay>

  return {
    dateKey,
    ...(normalizeTimestamp(day.clockInAt) ? { clockInAt: day.clockInAt as string } : {}),
    ...(normalizeTimestamp(day.clockOutAt) ? { clockOutAt: day.clockOutAt as string } : {}),
    fishMinutes: Math.max(0, clampNumber(day.fishMinutes, 0, 0, 24 * 60)),
    idleMinutes: Math.max(0, clampNumber(day.idleMinutes, 0, 0, 24 * 60)),
    ...(typeof day.note === 'string' && day.note.trim() ? { note: day.note } : {}),
    updatedAt: normalizeTimestamp(day.updatedAt) || new Date(0).toISOString(),
  }
}

function normalizeOvertime(raw: unknown): OvertimeEntry | null {
  if (!raw || typeof raw !== 'object') {
    return null
  }

  const entry = raw as Partial<OvertimeEntry>
  if (
    typeof entry.id !== 'string' ||
    typeof entry.dateKey !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(entry.dateKey)
  ) {
    return null
  }

  return {
    id: entry.id,
    dateKey: entry.dateKey,
    minutes: Math.max(0, Math.round(clampNumber(entry.minutes, 0, 0, 24 * 60))),
    clockOutAt: normalizeTimestamp(entry.clockOutAt) || `${entry.dateKey}T00:00:00.000Z`,
    ...(typeof entry.note === 'string' && entry.note.trim() ? { note: entry.note } : {}),
    createdAt: normalizeTimestamp(entry.createdAt) || new Date(0).toISOString(),
    updatedAt: normalizeTimestamp(entry.updatedAt) || new Date(0).toISOString(),
    ...(normalizeTimestamp(entry.deletedAt) ? { deletedAt: entry.deletedAt as string } : {}),
  }
}

function normalizeCompUse(raw: unknown): CompUse | null {
  if (!raw || typeof raw !== 'object') {
    return null
  }

  const entry = raw as Partial<CompUse>
  if (typeof entry.id !== 'string' || typeof entry.dateKey !== 'string') {
    return null
  }

  return {
    id: entry.id,
    dateKey: entry.dateKey,
    minutes: Math.max(0, Math.round(clampNumber(entry.minutes, 0, 0, 24 * 60))),
    ...(typeof entry.note === 'string' && entry.note.trim() ? { note: entry.note } : {}),
    createdAt: normalizeTimestamp(entry.createdAt) || new Date(0).toISOString(),
    updatedAt: normalizeTimestamp(entry.updatedAt) || new Date(0).toISOString(),
    ...(normalizeTimestamp(entry.deletedAt) ? { deletedAt: entry.deletedAt as string } : {}),
  }
}

export function normalizeWorkData(raw: unknown): WorkData {
  const data = (raw && typeof raw === 'object' ? raw : {}) as Partial<WorkData>
  const days: Record<string, WorkDay> = {}

  if (data.days && typeof data.days === 'object') {
    for (const [dateKey, value] of Object.entries(data.days)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
        continue
      }

      const day = normalizeDay(dateKey, value)
      if (day) {
        days[dateKey] = day
      }
    }
  }

  return {
    settings: normalizeWorkSettings(data.settings),
    days,
    overtime: Array.isArray(data.overtime)
      ? data.overtime.map(normalizeOvertime).filter((entry): entry is OvertimeEntry => entry != null)
      : [],
    compUses: Array.isArray(data.compUses)
      ? data.compUses.map(normalizeCompUse).filter((entry): entry is CompUse => entry != null)
      : [],
    settingsUpdatedAt: normalizeTimestamp(data.settingsUpdatedAt) || new Date(0).toISOString(),
  }
}

export function addDaysKey(dateKey: string, days: number) {
  const date = fromDateKey(dateKey)
  date.setDate(date.getDate() + days)
  return toDateKey(date)
}

export function timeToMinutes(value: string) {
  const [hours, minutes] = value.split(':').map(Number)
  return (Number.isFinite(hours) ? hours : 0) * 60 + (Number.isFinite(minutes) ? minutes : 0)
}

export function minutesToTime(totalMinutes: number) {
  const normalized = ((Math.round(totalMinutes) % 1440) + 1440) % 1440
  return `${String(Math.floor(normalized / 60)).padStart(2, '0')}:${String(
    normalized % 60,
  ).padStart(2, '0')}`
}

function atTimeOf(date: Date, hm: string) {
  const [hours, minutes] = hm.split(':').map(Number)
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), hours, minutes, 0, 0)
}

/** 某一天实际净在岗分钟（扣午休、封顶到下班时间） */
export function getDayOnDutyMinutes(day: WorkDay | undefined, settings: WorkSettings) {
  if (!day?.clockInAt) {
    return 0
  }

  const clockIn = new Date(day.clockInAt)
  if (Number.isNaN(clockIn.getTime())) {
    return 0
  }

  const endAtClock = atTimeOf(clockIn, settings.workEnd).getTime()
  const lunchEndAt = atTimeOf(clockIn, settings.lunchEnd).getTime()
  const clockOut = day.clockOutAt ? new Date(day.clockOutAt) : null
  const rawEnd =
    clockOut && !Number.isNaN(clockOut.getTime()) ? clockOut.getTime() : endAtClock
  const end = Math.min(Math.max(rawEnd, clockIn.getTime()), endAtClock)
  const lunch = settings.lunchEnabled && end >= lunchEndAt ? settings.lunchMinutes : 0

  return Math.max(0, Math.round((end - clockIn.getTime()) / MINUTE - lunch))
}

/** 统计摸鱼时的单日封顶：有打卡用实际上岗时长，没打卡按标准班时（默认不打卡） */
export function getDayFishCapMinutes(day: WorkDay | undefined, settings: WorkSettings) {
  const clocked = getDayOnDutyMinutes(day, settings)
  if (clocked > 0) return clocked

  const [startH, startM] = settings.workStart.split(':').map(Number)
  const [endH, endM] = settings.workEnd.split(':').map(Number)
  const standard = endH * 60 + endM - (startH * 60 + startM)
  const lunch = settings.lunchEnabled ? settings.lunchMinutes : 0
  return Math.max(0, standard - lunch)
}

export type FishTask = {
  completed?: boolean
  deletedAt?: string
  fishMinutes?: number
}

/** 单件私事的真实耗时；没记过的按设置里的默认值兜底 */
export function getTaskFishMinutes(task: FishTask, settings: WorkSettings) {
  if (!task.completed || task.deletedAt) {
    return 0
  }

  return Math.max(0, Math.round(task.fishMinutes ?? settings.defaultTaskFishMinutes))
}

export function sumTaskFishMinutes(
  tasks: FishTask[] | undefined,
  settings: WorkSettings,
) {
  return (tasks ?? []).reduce((total, task) => total + getTaskFishMinutes(task, settings), 0)
}

export type ShiftState = 'before' | 'working' | 'off' | 'overtime'

export type ShiftStats = {
  dateKey: string
  state: ShiftState
  clockInAt: Date | null
  clockOutAt: Date | null
  isClockedIn: boolean
  isClockedOut: boolean
  regularMinutes: number
  /** 实际在岗时长（未扣午休），仅用于「已上班」展示 */
  elapsedMinutes: number
  overtimeMinutes: number
  targetMinutes: number
  progress: number
  earnings: number
  hourlyRate: number
  fishMinutes: number
  fishPercent: number
  completedTasks: number
  fishIndex: number
  fishBadge: string
  workMinutes: number
  countdownMinutes: number
}

/** 一次下班打卡能记多少加班：从下班时间起算，且必须熬过加班起算点 */
export function getOvertimeMinutesAt(clockOutAt: Date, settings: WorkSettings) {
  if (Number.isNaN(clockOutAt.getTime())) {
    return 0
  }
  const endAt = atTimeOf(clockOutAt, settings.workEnd)
  const overtimeAt = atTimeOf(clockOutAt, settings.overtimeStart)
  if (clockOutAt.getTime() < overtimeAt.getTime()) {
    return 0
  }
  return Math.max(0, Math.floor((clockOutAt.getTime() - endAt.getTime()) / MINUTE))
}

export function getShiftStats(
  work: WorkData,
  now: Date,
  completedTasks = 0,
  rawFishMinutes = 0,
): ShiftStats {
  const dateKey = toDateKey(now)
  const settings = work.settings
  const day = work.days[dateKey]

  const startAt = atTimeOf(now, settings.workStart)
  const endAt = atTimeOf(now, settings.workEnd)
  const lunchEndAt = atTimeOf(now, settings.lunchEnd)

  const recordedClockIn = day?.clockInAt ? new Date(day.clockInAt) : null
  const clockInAt = recordedClockIn ?? (now.getTime() >= startAt.getTime() ? startAt : null)
  const recordedClockOut = day?.clockOutAt ? new Date(day.clockOutAt) : null
  const clockOutAt =
    recordedClockOut && !Number.isNaN(recordedClockOut.getTime()) ? recordedClockOut : null
  const endPoint = clockOutAt ?? now

  const rawRegularMinutes = clockInAt
    ? Math.max(
        0,
        (Math.min(endPoint.getTime(), endAt.getTime()) - clockInAt.getTime()) / MINUTE,
      )
    : 0
  const lunchMinutes =
    settings.lunchEnabled && endPoint.getTime() >= lunchEndAt.getTime() ? settings.lunchMinutes : 0
  const regularMinutes = Math.max(0, Math.round(rawRegularMinutes - lunchMinutes))

  // 默认不需要下班打卡：下班时间一到，工时自动封顶。只有真的打了下班卡且过了加班起算点，才记加班。
  const overtimeMinutes =
    clockInAt && clockOutAt ? getOvertimeMinutesAt(clockOutAt, settings) : 0

  let state: ShiftState = 'before'
  if (clockInAt) {
    if (clockOutAt) {
      state = overtimeMinutes > 0 ? 'overtime' : 'off'
    } else {
      state = now.getTime() < endAt.getTime() ? 'working' : 'off'
    }
  }

  const targetMinutes = Math.max(
    1,
    (endAt.getTime() - startAt.getTime()) / MINUTE -
      (settings.lunchEnabled ? settings.lunchMinutes : 0),
  )
  const progress = Math.min(1, Math.max(0, regularMinutes / targetMinutes))

  const hourlyRate = settings.monthlySalary / MONTHLY_WORK_DAYS / HOURS_PER_DAY
  const earnings =
    (regularMinutes / 60) * hourlyRate + (overtimeMinutes / 60) * hourlyRate * 1.5

  const fishMinutes = Math.max(0, Math.min(regularMinutes, Math.round(rawFishMinutes)))
  const fishPercent =
    regularMinutes > 0 ? Math.round((fishMinutes / regularMinutes) * 100) : 0
  const denominator = regularMinutes + overtimeMinutes * 0.5
  const fishIndex =
    denominator >= 30 ? Math.min(100, Math.round((fishMinutes / denominator) * 100)) : 0

  let countdownMinutes: number
  if (state === 'before') {
    countdownMinutes = Math.max(0, (startAt.getTime() - now.getTime()) / MINUTE)
  } else if (state === 'working') {
    countdownMinutes = Math.max(0, (endAt.getTime() - now.getTime()) / MINUTE)
  } else if (state === 'overtime' && clockOutAt) {
    countdownMinutes = Math.max(0, (clockOutAt.getTime() - endAt.getTime()) / MINUTE)
  } else {
    countdownMinutes = 0
  }

  return {
    dateKey,
    state,
    clockInAt,
    clockOutAt,
    isClockedIn: Boolean(recordedClockIn),
    isClockedOut: Boolean(clockOutAt),
    regularMinutes,
    elapsedMinutes: Math.round(rawRegularMinutes),
    overtimeMinutes,
    targetMinutes: Math.round(targetMinutes),
    progress,
    earnings,
    hourlyRate,
    fishMinutes,
    fishPercent,
    completedTasks,
    fishIndex,
    fishBadge: FISH_BADGES.find((badge) => fishIndex <= badge.max)?.label ?? '带薪养老',
    workMinutes: Math.max(0, Math.round(regularMinutes - fishMinutes)),
    countdownMinutes,
  }
}

export type CompCoupon = {
  id: string
  dateKey: string
  minutes: number
  remaining: number
  expiresKey: string
  daysLeft: number
  note?: string
  isUrgent: boolean
}

export type CompSummary = {
  coupons: CompCoupon[]
  availableMinutes: number
  expiredMinutes: number
  activeCount: number
}

export function getCompSummary(work: WorkData, todayKey = toDateKey(new Date())): CompSummary {
  const validDays = work.settings.compValidDays
  const entries = work.overtime
    .filter((entry) => !entry.deletedAt && entry.minutes > 0)
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey) || a.createdAt.localeCompare(b.createdAt))

  const pool = entries.map((entry) => {
    const expiresKey = addDaysKey(entry.dateKey, validDays)
    return {
      id: entry.id,
      dateKey: entry.dateKey,
      minutes: entry.minutes,
      remaining: entry.minutes,
      expiresKey,
      daysLeft: daysBetween(todayKey, expiresKey),
      note: entry.note,
      isUrgent: false,
    } satisfies CompCoupon
  })

  let usedMinutes = work.compUses
    .filter((entry) => !entry.deletedAt)
    .reduce((total, entry) => total + entry.minutes, 0)

  for (const coupon of pool) {
    if (usedMinutes <= 0) {
      break
    }

    const take = Math.min(coupon.remaining, usedMinutes)
    coupon.remaining -= take
    usedMinutes -= take
  }

  const coupons = pool
    .filter((coupon) => coupon.remaining > 0 && coupon.expiresKey >= todayKey)
    .map((coupon) => ({ ...coupon, isUrgent: coupon.daysLeft <= 30 }))
    .sort((a, b) => a.daysLeft - b.daysLeft)

  return {
    coupons,
    availableMinutes: coupons.reduce((total, coupon) => total + coupon.remaining, 0),
    expiredMinutes: pool
      .filter((coupon) => coupon.expiresKey < todayKey)
      .reduce((total, coupon) => total + coupon.remaining, 0),
    activeCount: coupons.length,
  }
}

export type PeriodKey = 'week' | 'month' | 'year'

export type PeriodStats = {
  key: PeriodKey
  title: string
  bars: number[]
  activeBar: number
  barsLabel: string
  totalsLabel: string
  contractHours: number
  overtimeHours: number
  fishHours: number
  nominalRate: number
  onDutyRate: number
  fishRate: number
  score: number
}

export type CompletedTaskLookup = Record<
  string,
  { completed?: boolean; deletedAt?: string; fishMinutes?: number }[] | undefined
>

function sumFishForDate(
  tasksByDate: CompletedTaskLookup,
  dateKey: string,
  settings: WorkSettings,
) {
  return sumTaskFishMinutes(tasksByDate[dateKey], settings)
}

function startOfWeek(date: Date) {
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  day.setDate(day.getDate() - ((day.getDay() + 6) % 7))
  return day
}

function buildPeriodKeys(key: PeriodKey, now: Date) {
  const year = now.getFullYear()
  const month = now.getMonth()

  if (key === 'week') {
    const start = toDateKey(startOfWeek(now))
    return Array.from({ length: 7 }, (_, index) => addDaysKey(start, index))
  }

  if (key === 'month') {
    const days = new Date(year, month + 1, 0).getDate()
    return Array.from(
      { length: days },
      (_, index) => `${year}-${String(month + 1).padStart(2, '0')}-${String(index + 1).padStart(2, '0')}`,
    )
  }

  const days = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 366 : 365
  return Array.from({ length: days }, (_, index) => addDaysKey(`${year}-01-01`, index))
}

export function getPeriodStats(
  work: WorkData,
  key: PeriodKey,
  now: Date,
  tasksByDate: CompletedTaskLookup = {},
): PeriodStats {
  const keys = buildPeriodKeys(key, now)
  const keySet = new Set(keys)
  const overtimeByDate = new Map<string, number>()

  for (const entry of work.overtime) {
    if (entry.deletedAt || entry.minutes <= 0 || !keySet.has(entry.dateKey)) {
      continue
    }
    overtimeByDate.set(entry.dateKey, (overtimeByDate.get(entry.dateKey) ?? 0) + entry.minutes)
  }

  const overtimeMinutes = [...overtimeByDate.values()].reduce((total, value) => total + value, 0)
  const fishMinutes = keys.reduce(
    (total, dateKey) =>
      total +
      Math.min(
        getDayFishCapMinutes(work.days[dateKey], work.settings),
        sumFishForDate(tasksByDate, dateKey, work.settings),
      ),
    0,
  )

  const overtimeHours = overtimeMinutes / 60
  const fishHours = fishMinutes / 60

  let contractHours = MONTHLY_WORK_DAYS * 12 * HOURS_PER_DAY
  let salary = work.settings.monthlySalary * 12
  let bars: number[] = []
  let activeBar = now.getMonth()
  let barsLabel = '每月加班 · 1 月起'
  let title = `${now.getFullYear()} 年性价比`
  let totalsLabel = `全年 ${formatHours(overtimeMinutes)}小时 · 摸鱼 ${formatHours(fishMinutes)}小时`

  if (key === 'week') {
    const monthDay = (dateKey: string) => `${Number(dateKey.slice(5, 7))}/${Number(dateKey.slice(8, 10))}`
    contractHours = 5 * HOURS_PER_DAY
    salary = (work.settings.monthlySalary / MONTHLY_WORK_DAYS) * 5
    bars = keys.map((dateKey) => (overtimeByDate.get(dateKey) ?? 0) / 60)
    activeBar = (now.getDay() + 6) % 7
    barsLabel = '每天加班 · 周一起'
    title = `本周性价比 · ${monthDay(keys[0])}–${monthDay(keys[6])}`
    totalsLabel = `本周 ${formatHours(overtimeMinutes)}小时 · 摸鱼 ${formatHours(fishMinutes)}小时`
  } else if (key === 'month') {
    const buckets = [0, 0, 0, 0, 0]
    for (const dateKey of keys) {
      const index = Math.min(4, Math.floor((Number(dateKey.slice(8, 10)) - 1) / 7))
      buckets[index] += (overtimeByDate.get(dateKey) ?? 0) / 60
    }
    contractHours = MONTHLY_WORK_DAYS * HOURS_PER_DAY
    salary = work.settings.monthlySalary
    bars = buckets
    activeBar = Math.min(4, Math.floor((now.getDate() - 1) / 7))
    barsLabel = '每周加班 · 1 日起'
    title = `${now.getMonth() + 1} 月性价比`
    totalsLabel = `本月 ${formatHours(overtimeMinutes)}小时 · 摸鱼 ${formatHours(fishMinutes)}小时`
  } else {
    bars = Array.from({ length: 12 }, (_, index) => {
      const monthPrefix = `${now.getFullYear()}-${String(index + 1).padStart(2, '0')}`
      let total = 0
      for (const [dateKey, minutes] of overtimeByDate) {
        if (dateKey.startsWith(monthPrefix)) {
          total += minutes
        }
      }
      return total / 60
    })
  }

  const nominalRate = salary / contractHours
  const onDutyRate = salary / (contractHours + overtimeHours)
  const fishRate = salary / Math.max(1, contractHours + overtimeHours - fishHours)
  const score = onDutyRate > 0 ? Math.round((fishRate / onDutyRate) * 100) : 100

  return {
    key,
    title,
    bars,
    activeBar,
    barsLabel,
    totalsLabel,
    contractHours,
    overtimeHours,
    fishHours,
    nominalRate,
    onDutyRate,
    fishRate,
    score,
  }
}

export type MonthStats = {
  overtimeHours: number
  availableHours: number
  averageFishPercent: number
  daysWithFish: number
}

export function getMonthStats(
  work: WorkData,
  now: Date,
  tasksByDate: CompletedTaskLookup = {},
): MonthStats {
  const monthPrefix = toDateKey(now).slice(0, 7)
  const overtimeMinutes = work.overtime
    .filter((entry) => !entry.deletedAt && entry.dateKey.startsWith(monthPrefix))
    .reduce((total, entry) => total + entry.minutes, 0)

  const { availableMinutes } = getCompSummary(work)

  const shares = buildPeriodKeys('month', now)
    .filter((dateKey) => dateKey.startsWith(monthPrefix))
    .map((dateKey) => {
      const cap = getDayFishCapMinutes(work.days[dateKey], work.settings)
      if (cap <= 0) {
        return 0
      }

      const fish = Math.min(cap, sumFishForDate(tasksByDate, dateKey, work.settings))
      return Math.round((fish / cap) * 100)
    })
    .filter((share) => share > 0)

  return {
    overtimeHours: overtimeMinutes / 60,
    availableHours: availableMinutes / 60,
    averageFishPercent: shares.length
      ? Math.round(shares.reduce((total, value) => total + value, 0) / shares.length)
      : 0,
    daysWithFish: shares.length,
  }
}

export function formatHours(minutes: number) {
  const hours = minutes / 60
  return Number.isInteger(hours) ? String(hours) : hours.toFixed(1)
}

/** 统一用中文单位：45分钟、1.5小时 */
export function formatMinutesShort(minutes: number) {
  const total = Math.max(0, Math.round(minutes))
  return total < 60 ? `${total}分钟` : `${formatHours(total)}小时`
}

export function formatMoney(value: number) {
  if (!Number.isFinite(value)) {
    return '¥0'
  }

  return `¥${Math.round(value).toLocaleString('zh-CN')}`
}

export function formatRate(value: number) {
  return `¥${value.toFixed(1)}`
}

export function formatCountdown(minutes: number) {
  const total = Math.max(0, Math.round(minutes))
  const hours = Math.floor(total / 60)
  const rest = total % 60

  return hours > 0 ? `${hours}:${String(rest).padStart(2, '0')}` : `${rest}分钟`
}

export function formatClock(date: Date | null) {
  if (!date) {
    return '—'
  }

  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

export function buildOvertimeCsv(work: WorkData) {  const rows = [['日期', '加班时长(小时)', '下班时间', '备注']]
  const entries = [...work.overtime]
    .filter((entry) => !entry.deletedAt)
    .sort((a, b) => b.dateKey.localeCompare(a.dateKey))

  for (const entry of entries) {
    const clockOut = new Date(entry.clockOutAt)
    const clockOutLabel = Number.isNaN(clockOut.getTime())
      ? ''
      : `${String(clockOut.getHours()).padStart(2, '0')}:${String(clockOut.getMinutes()).padStart(2, '0')}`

    rows.push([entry.dateKey, formatHours(entry.minutes), clockOutLabel, entry.note ?? ''])
  }

  return `\uFEFF${rows
    .map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(','))
    .join('\n')}\n`
}

function isNewer(candidate: string | undefined, current: string | undefined) {
  return (Date.parse(candidate ?? '') || 0) >= (Date.parse(current ?? '') || 0)
}

function mergeRecords<T extends { id: string; updatedAt: string }>(local: T[], remote: T[]) {
  const merged = new Map<string, T>()

  for (const entry of local) {
    merged.set(entry.id, entry)
  }

  for (const entry of remote) {
    const current = merged.get(entry.id)
    if (!current || isNewer(entry.updatedAt, current.updatedAt)) {
      merged.set(entry.id, entry)
    }
  }

  return [...merged.values()]
}

export function mergeWorkData(local: WorkData, remote: unknown): WorkData {
  if (!remote || typeof remote !== 'object') {
    return local
  }

  const remoteWork = normalizeWorkData(remote)
  const settings =
    isNewer(remoteWork.settingsUpdatedAt, local.settingsUpdatedAt)
      ? remoteWork.settings
      : local.settings
  const settingsUpdatedAt = isNewer(remoteWork.settingsUpdatedAt, local.settingsUpdatedAt)
    ? remoteWork.settingsUpdatedAt
    : local.settingsUpdatedAt

  const days: Record<string, WorkDay> = { ...local.days }
  for (const [dateKey, day] of Object.entries(remoteWork.days)) {
    const current = days[dateKey]
    if (!current || isNewer(day.updatedAt, current.updatedAt)) {
      days[dateKey] = day
    }
  }

  return {
    settings,
    settingsUpdatedAt,
    days,
    overtime: mergeRecords(local.overtime, remoteWork.overtime),
    compUses: mergeRecords(local.compUses, remoteWork.compUses),
  }
}

