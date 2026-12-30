const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  clipboard,
  dialog,
  ipcMain,
  nativeImage,
  Notification,
  screen,
  shell,
} = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { execFile } = require('node:child_process');
const { createHash, randomUUID } = require('node:crypto');

const appName = 'daily';
const legacyAppName = 'neumorphic-todo';

app.setName(appName);
const hasSingleInstanceLock = app.requestSingleInstanceLock();

const isDev = Boolean(process.env.VITE_DEV_SERVER_URL);
const userDataPath = app.getPath('userData');
const legacyUserDataPath = path.join(app.getPath('appData'), legacyAppName);
const storePath = path.join(userDataPath, 'tasks.json');
const diaryStorePath = path.join(userDataPath, 'diaries.json');
const workStorePath = path.join(userDataPath, 'work.json');
const widgetStatePath = path.join(userDataPath, 'widget-state.json');
const profileStorePath = path.join(userDataPath, 'profile.json');
const syncSettingsPath = path.join(userDataPath, 'sync-settings.json');
const weeklyConfigPath = path.join(userDataPath, 'weekly-config.json');
const weeklyPromptPath = path.join(userDataPath, 'weekly-prompt.txt');
const weeklyPromptStatePath = path.join(userDataPath, 'weekly-prompt.state.json');
const aiKeyPath = path.join(userDataPath, 'ai-key');
const weeklySchedulePath = path.join(userDataPath, 'weekly-schedule.json');
const iconPath = path.join(__dirname, '../build/icon.png');
const defaultFeatureSettings = {
  calendarEnabled: false,
  diaryEnabled: false,
};
let mainWindow = null;
let widgetWindow = null;
let tray = null;
let pendingBadgeCount = 0;
let reminderTimer = null;
let weeklyScheduleTimer = null;
let weeklyScheduleRunning = false;
const deliveredReminderKeys = new Set();

async function copyLegacyStoreFile(filename) {
  const sourcePath = path.join(legacyUserDataPath, filename);
  const targetPath = path.join(userDataPath, filename);

  try {
    await fs.access(targetPath);
    return;
  } catch {
    // Continue only when the new file does not exist yet.
  }

  try {
    await fs.access(sourcePath);
    await fs.mkdir(userDataPath, { recursive: true });
    await fs.copyFile(sourcePath, targetPath);
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      console.error(`Failed to migrate ${filename} from legacy store:`, error);
    }
  }
}

async function migrateLegacyStores() {
  if (legacyUserDataPath === userDataPath) {
    return;
  }

  await Promise.all([copyLegacyStoreFile('tasks.json'), copyLegacyStoreFile('diaries.json')]);
}

async function ensureStore() {
  await migrateLegacyStores();

  try {
    await fs.access(storePath);
  } catch {
    await fs.mkdir(path.dirname(storePath), { recursive: true });
    await fs.writeFile(storePath, JSON.stringify({}, null, 2), 'utf8');
  }
}

function normalizeStore(raw) {
  if (raw && typeof raw === 'object' && raw.tasksByDate) {
    return {
      tasksByDate: raw.tasksByDate ?? {},
      recurringRules: normalizeRecurringRules(raw.recurringRules),
      featureSettings: normalizeFeatureSettings(raw.featureSettings),
    };
  }

  if (raw && typeof raw === 'object') {
    return {
      tasksByDate: raw,
      recurringRules: [],
      featureSettings: defaultFeatureSettings,
    };
  }

  return {
    tasksByDate: {},
    recurringRules: [],
    featureSettings: defaultFeatureSettings,
  };
}

function normalizeRecurringRules(raw) {
  if (!Array.isArray(raw)) {
    return [];
  }

  return raw
    .filter(
      (rule) =>
        rule &&
        typeof rule === 'object' &&
        typeof rule.id === 'string' &&
        typeof rule.taskId === 'string' &&
        typeof rule.text === 'string' &&
        Array.isArray(rule.weekdays),
    )
    .map((rule) => ({
      id: rule.id,
      taskId: rule.taskId,
      text: rule.text,
      weekdays: rule.weekdays.filter((weekday) => Number.isInteger(weekday) && weekday >= 0 && weekday <= 6),
      ...(typeof rule.reminderTime === 'string' && /^\d{2}:\d{2}$/.test(rule.reminderTime)
        ? { reminderTime: rule.reminderTime }
        : {}),
      ...(Number.isFinite(rule.fishMinutes) && rule.fishMinutes > 0
        ? { fishMinutes: Math.min(480, Math.round(rule.fishMinutes)) }
        : {}),
    }));
}

function normalizeFeatureSettings(raw) {
  if (!raw || typeof raw !== 'object') {
    return defaultFeatureSettings;
  }

  return {
    calendarEnabled:
      typeof raw.calendarEnabled === 'boolean'
        ? raw.calendarEnabled
        : defaultFeatureSettings.calendarEnabled,
    diaryEnabled:
      typeof raw.diaryEnabled === 'boolean' ? raw.diaryEnabled : defaultFeatureSettings.diaryEnabled,
  };
}

async function readTasks() {
  await ensureStore();

  try {
    const raw = await fs.readFile(storePath, 'utf8');
    if (!raw.trim()) {
      return normalizeStore(null);
    }
    return normalizeStore(JSON.parse(raw));
  } catch (error) {
    console.error('Failed to read tasks store:', error);
    return normalizeStore(null);
  }
}

function countStoredTasks(tasksByDate) {
  return Object.values(tasksByDate || {}).reduce(
    (total, list) => total + (Array.isArray(list) ? list.length : 0),
    0,
  );
}

async function writeTasksInner(data) {
  const normalized = normalizeStore(data);
  normalized.tasksByDate = pruneExpiredRecurringTasks(normalized.tasksByDate);
  await fs.mkdir(path.dirname(storePath), { recursive: true });

  // 任务数突然大幅减少时先留一份旧文件，避免误删后无法找回（最多保留 5 份）
  const previous = await fs.readFile(storePath, 'utf8').catch(() => null);
  if (previous) {
    try {
      const before = countStoredTasks(JSON.parse(previous).tasksByDate);
      const after = countStoredTasks(normalized.tasksByDate);
      if (before > 5 && after < before * 0.7) {
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        await fs.writeFile(
          path.join(userDataPath, `tasks.backup-${stamp}.json`),
          previous,
          'utf8',
        );
        const backups = (await fs.readdir(userDataPath))
          .filter((name) => /^tasks\.backup-.*\.json$/.test(name))
          .sort();
        for (const old of backups.slice(0, -5)) {
          await fs.unlink(path.join(userDataPath, old)).catch(() => {});
        }
      }
    } catch (error) {
      console.error('Failed to back up tasks before overwrite:', error);
    }
  }

  // 兜底：绝不让空任务数据覆盖非空文件（多窗口同时启动时，渲染层可能短暂拿到未加载的空状态）
  let previousCount = 0;
  if (previous) {
    try {
      previousCount = countStoredTasks(JSON.parse(previous).tasksByDate);
    } catch (error) {
      console.error('Failed to parse previous tasks store:', error);
    }
  }
  const nextCount = countStoredTasks(normalized.tasksByDate);
  if (previousCount > 0 && nextCount === 0) {
    console.warn('[tasks] refused empty overwrite; keeping previous store');
    try {
      return JSON.parse(previous);
    } catch {
      return normalizeStore(null);
    }
  }

  // 原子写入：每个调用用独立临时文件 + rename，避免主窗口/悬浮窗同时写同一个 .tmp 导致 ENOENT
  const tmpPath = `${storePath}.${process.pid}.${randomUUID()}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(normalized, null, 2), 'utf8');
  try {
    await fs.rename(tmpPath, storePath);
  } catch (error) {
    await fs.unlink(tmpPath).catch(() => {});
    throw error;
  }
  return normalized;
}

// 同一进程内的写入串行排队，避免两次写盘交错导致读到半截文件或 rename 冲突
let tasksWriteQueue = Promise.resolve();
function writeTasks(data) {
  const next = tasksWriteQueue.then(() => writeTasksInner(data), () => writeTasksInner(data));
  tasksWriteQueue = next.catch(() => {});
  return next;
}

function pruneExpiredRecurringTasks(tasksByDate) {
  const todayKey = toDateKey(new Date());
  return Object.fromEntries(
    Object.entries(tasksByDate)
      .map(([dateKey, tasks]) => [
        dateKey,
        dateKey < todayKey ? tasks.filter((task) => !task.recurringRuleId) : tasks,
      ])
      .filter(([, tasks]) => tasks.length > 0),
  );
}

function normalizeDiaryEntries(raw) {
  if (raw && typeof raw === 'object' && !Array.isArray(raw) && raw.entries) {
    return normalizeDiaryEntries(raw.entries);
  }

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(raw).filter(
      ([dateKey, content]) =>
        /^\d{4}-\d{2}-\d{2}$/.test(dateKey) && typeof content === 'string',
    ),
  );
}

function normalizeTimestampMap(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(raw).filter(
      ([dateKey, timestamp]) =>
        /^\d{4}-\d{2}-\d{2}$/.test(dateKey) &&
        typeof timestamp === 'string' &&
        !Number.isNaN(Date.parse(timestamp)),
    ),
  );
}

function normalizeDiarySyncData(raw) {
  if (raw && typeof raw === 'object' && !Array.isArray(raw) && raw.entries) {
    return {
      entries: normalizeDiaryEntries(raw.entries),
      updatedAtByDate: normalizeTimestampMap(raw.updatedAtByDate),
      deletedAtByDate: normalizeTimestampMap(raw.deletedAtByDate),
    };
  }

  const entries = normalizeDiaryEntries(raw);
  const now = new Date().toISOString();

  return {
    entries,
    updatedAtByDate: Object.fromEntries(Object.keys(entries).map((dateKey) => [dateKey, now])),
    deletedAtByDate: {},
  };
}

async function ensureDiaryStore() {
  await migrateLegacyStores();

  try {
    await fs.access(diaryStorePath);
  } catch {
    await fs.mkdir(path.dirname(diaryStorePath), { recursive: true });
    await fs.writeFile(diaryStorePath, JSON.stringify({}, null, 2), 'utf8');
  }
}

async function readDiaries() {
  await ensureDiaryStore();

  try {
    const raw = await fs.readFile(diaryStorePath, 'utf8');
    if (!raw.trim()) {
      return normalizeDiarySyncData(null);
    }
    return normalizeDiarySyncData(JSON.parse(raw));
  } catch (error) {
    console.error('Failed to read diary store:', error);
    return normalizeDiarySyncData(null);
  }
}

async function writeDiaries(diariesByDate) {
  const normalized = normalizeDiarySyncData(diariesByDate);
  await fs.mkdir(path.dirname(diaryStorePath), { recursive: true });
  await fs.writeFile(diaryStorePath, JSON.stringify(normalized, null, 2), 'utf8');
  return normalized;
}

const APP_THEMES = ['mint', 'native', 'journal', 'candy', 'glass'];

const DEFAULT_WORK_SETTINGS = {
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
};

function clampNumber(value, fallback, min, max) {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, numeric));
}

function normalizeTimeValue(value, fallback) {
  return typeof value === 'string' && /^\d{2}:\d{2}$/.test(value) ? value : fallback;
}

function normalizeWorkSettings(raw) {
  const settings = raw && typeof raw === 'object' ? raw : {};

  return {
    theme: APP_THEMES.includes(settings.theme) ? settings.theme : DEFAULT_WORK_SETTINGS.theme,
    monthlySalary: Math.round(
      clampNumber(settings.monthlySalary, DEFAULT_WORK_SETTINGS.monthlySalary, 0, 10000000),
    ),
    workStart: normalizeTimeValue(settings.workStart, DEFAULT_WORK_SETTINGS.workStart),
    workEnd: normalizeTimeValue(settings.workEnd, DEFAULT_WORK_SETTINGS.workEnd),
    overtimeStart: normalizeTimeValue(settings.overtimeStart, DEFAULT_WORK_SETTINGS.overtimeStart),
    lunchEnabled:
      typeof settings.lunchEnabled === 'boolean'
        ? settings.lunchEnabled
        : DEFAULT_WORK_SETTINGS.lunchEnabled,
    lunchMinutes: Math.round(
      clampNumber(settings.lunchMinutes, DEFAULT_WORK_SETTINGS.lunchMinutes, 0, 240),
    ),
    lunchEnd: normalizeTimeValue(settings.lunchEnd, DEFAULT_WORK_SETTINGS.lunchEnd),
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
  };
}

function normalizeTimestampValue(value) {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : '';
}

function normalizeWorkData(raw) {
  const data = raw && typeof raw === 'object' ? raw : {};
  const days = {};

  if (data.days && typeof data.days === 'object') {
    for (const [dateKey, value] of Object.entries(data.days)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || !value || typeof value !== 'object') {
        continue;
      }

      days[dateKey] = {
        dateKey,
        ...(normalizeTimestampValue(value.clockInAt) ? { clockInAt: value.clockInAt } : {}),
        ...(normalizeTimestampValue(value.clockOutAt) ? { clockOutAt: value.clockOutAt } : {}),
        fishMinutes: Math.max(0, clampNumber(value.fishMinutes, 0, 0, 1440)),
        idleMinutes: Math.max(0, clampNumber(value.idleMinutes, 0, 0, 1440)),
        ...(typeof value.note === 'string' && value.note.trim() ? { note: value.note } : {}),
        updatedAt: normalizeTimestampValue(value.updatedAt) || new Date(0).toISOString(),
      };
    }
  }

  const overtime = (Array.isArray(data.overtime) ? data.overtime : [])
    .filter(
      (entry) =>
        entry &&
        typeof entry === 'object' &&
        typeof entry.id === 'string' &&
        typeof entry.dateKey === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(entry.dateKey),
    )
    .map((entry) => ({
      id: entry.id,
      dateKey: entry.dateKey,
      minutes: Math.max(0, Math.round(clampNumber(entry.minutes, 0, 0, 1440))),
      clockOutAt: normalizeTimestampValue(entry.clockOutAt) || `${entry.dateKey}T00:00:00.000Z`,
      ...(typeof entry.note === 'string' && entry.note.trim() ? { note: entry.note } : {}),
      createdAt: normalizeTimestampValue(entry.createdAt) || new Date(0).toISOString(),
      updatedAt: normalizeTimestampValue(entry.updatedAt) || new Date(0).toISOString(),
      ...(normalizeTimestampValue(entry.deletedAt) ? { deletedAt: entry.deletedAt } : {}),
    }));

  const compUses = (Array.isArray(data.compUses) ? data.compUses : [])
    .filter(
      (entry) =>
        entry && typeof entry === 'object' && typeof entry.id === 'string' && typeof entry.dateKey === 'string',
    )
    .map((entry) => ({
      id: entry.id,
      dateKey: entry.dateKey,
      minutes: Math.max(0, Math.round(clampNumber(entry.minutes, 0, 0, 1440))),
      ...(typeof entry.note === 'string' && entry.note.trim() ? { note: entry.note } : {}),
      createdAt: normalizeTimestampValue(entry.createdAt) || new Date(0).toISOString(),
      updatedAt: normalizeTimestampValue(entry.updatedAt) || new Date(0).toISOString(),
      ...(normalizeTimestampValue(entry.deletedAt) ? { deletedAt: entry.deletedAt } : {}),
    }));

  return {
    settings: normalizeWorkSettings(data.settings),
    days,
    overtime,
    compUses,
    settingsUpdatedAt: normalizeTimestampValue(data.settingsUpdatedAt) || new Date(0).toISOString(),
  };
}

function isNewerValue(candidate, current) {
  return (Date.parse(candidate) || 0) >= (Date.parse(current) || 0);
}

function mergeWorkRecords(local, remote) {
  const merged = new Map();

  for (const entry of local) {
    merged.set(entry.id, entry);
  }

  for (const entry of remote) {
    const current = merged.get(entry.id);
    if (!current || isNewerValue(entry.updatedAt, current.updatedAt)) {
      merged.set(entry.id, entry);
    }
  }

  return [...merged.values()];
}

function mergeWorkData(local, remote) {
  if (!remote || typeof remote !== 'object') {
    return local;
  }

  const left = normalizeWorkData(local);
  const right = normalizeWorkData(remote);
  const remoteSettingsWin = isNewerValue(right.settingsUpdatedAt, left.settingsUpdatedAt);

  const days = { ...left.days };
  for (const [dateKey, day] of Object.entries(right.days)) {
    const current = days[dateKey];
    if (!current || isNewerValue(day.updatedAt, current.updatedAt)) {
      days[dateKey] = day;
    }
  }

  return {
    settings: remoteSettingsWin ? right.settings : left.settings,
    settingsUpdatedAt: remoteSettingsWin ? right.settingsUpdatedAt : left.settingsUpdatedAt,
    days,
    overtime: mergeWorkRecords(left.overtime, right.overtime),
    compUses: mergeWorkRecords(left.compUses, right.compUses),
  };
}

async function readWork() {
  try {
    const raw = await fs.readFile(workStorePath, 'utf8');
    if (!raw.trim()) {
      return normalizeWorkData(null);
    }
    return normalizeWorkData(JSON.parse(raw));
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      console.error('Failed to read work store:', error);
    }
    return normalizeWorkData(null);
  }
}

async function writeWork(data, senderWebContentsId) {
  const incoming = normalizeWorkData(data);
  let merged = incoming;

  try {
    const raw = await fs.readFile(workStorePath, 'utf8');
    if (raw.trim()) {
      merged = mergeWorkData(incoming, JSON.parse(raw));
    }
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      console.error('Failed to read work store before merge:', error);
    }
  }

  await fs.mkdir(path.dirname(workStorePath), { recursive: true });
  await fs.writeFile(workStorePath, JSON.stringify(merged, null, 2), 'utf8');

  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed() && window.webContents.id !== senderWebContentsId) {
      window.webContents.send('work:changed', merged);
    }
  }

  return merged;
}

const DEFAULT_PROFILE = { name: '', avatar: '', updatedAt: '' };

function normalizeProfile(data) {
  if (!data || typeof data !== 'object') {
    return { ...DEFAULT_PROFILE };
  }

  return {
    name: typeof data.name === 'string' ? data.name.slice(0, 24).trim() : '',
    avatar:
      typeof data.avatar === 'string' && data.avatar.startsWith('data:image/') ? data.avatar : '',
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : '',
  };
}

async function readProfile() {
  try {
    const raw = await fs.readFile(profileStorePath, 'utf8');
    if (!raw.trim()) {
      return { ...DEFAULT_PROFILE };
    }
    return normalizeProfile(JSON.parse(raw));
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      console.error('Failed to read profile store:', error);
    }
    return { ...DEFAULT_PROFILE };
  }
}

async function writeProfile(data, senderWebContentsId) {
  const profile = normalizeProfile(data);

  await fs.mkdir(path.dirname(profileStorePath), { recursive: true });
  await fs.writeFile(profileStorePath, JSON.stringify(profile, null, 2), 'utf8');

  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed() && window.webContents.id !== senderWebContentsId) {
      window.webContents.send('profile:changed', profile);
    }
  }

  return profile;
}

const DEFAULT_SYNC_SETTINGS = {
  enabled: false,
  autoSyncEnabled: false,
  owner: '',
  repo: '',
  branch: 'main',
  basePath: 'daily-data',
  token: '',
};

function normalizeSyncSettings(data) {
  if (!data || typeof data !== 'object') {
    return { ...DEFAULT_SYNC_SETTINGS };
  }

  const pick = (value, fallback) =>
    typeof value === 'string' && value.trim() ? value.trim() : fallback;

  return {
    enabled: Boolean(data.enabled),
    autoSyncEnabled: Boolean(data.autoSyncEnabled),
    owner: pick(data.owner, ''),
    repo: pick(data.repo, ''),
    branch: pick(data.branch, 'main'),
    basePath: pick(data.basePath, 'daily-data').replace(/^\/+|\/+$/g, '') || 'daily-data',
    token: typeof data.token === 'string' ? data.token.trim() : '',
  };
}

// 返回 null 表示还没有同步配置文件，渲染层据此决定是否迁移旧的 localStorage 设置。
async function readSyncSettings() {
  try {
    const raw = await fs.readFile(syncSettingsPath, 'utf8');
    if (!raw.trim()) {
      return null;
    }
    return normalizeSyncSettings(JSON.parse(raw));
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      console.error('Failed to read sync settings:', error);
    }
    return null;
  }
}

async function writeSyncSettings(data) {
  const normalized = normalizeSyncSettings(data);

  await fs.mkdir(path.dirname(syncSettingsPath), { recursive: true });
  await fs.writeFile(syncSettingsPath, JSON.stringify(normalized, null, 2), 'utf8');

  try {
    await fs.chmod(syncSettingsPath, 0o600);
  } catch (error) {
    console.error('Failed to restrict sync settings permissions:', error);
  }

  return normalized;
}

async function exportOvertimeCsv(csv) {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: '导出加班记录',
    defaultPath: path.join(app.getPath('downloads'), `Daily-overtime-${toDateKey(new Date())}.csv`),
    filters: [{ name: 'CSV', extensions: ['csv'] }],
  });

  if (result.canceled || !result.filePath) {
    return { canceled: true };
  }

  await fs.writeFile(result.filePath, String(csv ?? ''), 'utf8');
  return { canceled: false, filePath: result.filePath };
}

async function exportBackup(backup) {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: '导出 Daily 备份',
    defaultPath: path.join(app.getPath('downloads'), `Daily-backup-${toDateKey(new Date())}.json`),
    filters: [{ name: 'JSON 备份', extensions: ['json'] }],
  });

  if (result.canceled || !result.filePath) {
    return { canceled: true };
  }

  await fs.writeFile(result.filePath, JSON.stringify(backup, null, 2), 'utf8');
  return { canceled: false, filePath: result.filePath };
}

async function importBackup() {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: '导入 Daily 备份',
    properties: ['openFile'],
    filters: [{ name: 'JSON 备份', extensions: ['json'] }],
  });

  if (result.canceled || result.filePaths.length === 0) {
    return { canceled: true };
  }

  const filePath = result.filePaths[0];
  const content = await fs.readFile(filePath, 'utf8');
  return {
    canceled: false,
    filePath,
    data: JSON.parse(content),
  };
}

function getAutoLaunchEnabled() {
  return app.getLoginItemSettings().openAtLogin;
}

function setAutoLaunchEnabled(enabled) {
  app.setLoginItemSettings({
    openAtLogin: Boolean(enabled),
    openAsHidden: true,
  });

  return getAutoLaunchEnabled();
}

function toDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

function toTimeKey(date) {
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');

  return `${hours}:${minutes}`;
}

function createTask(text, recurringRuleId, fishMinutes) {
  return {
    id: randomUUID(),
    text,
    completed: false,
    createdAt: new Date().toISOString(),
    ...(recurringRuleId ? { recurringRuleId } : {}),
    ...(Number.isFinite(fishMinutes) && fishMinutes > 0 ? { fishMinutes } : {}),
  };
}

function applyRecurringRulesForDate(tasksByDate, rules, date) {
  const dateKey = toDateKey(date);
  const weekday = date.getDay();
  const activeRules = rules.filter((rule) => rule.weekdays.includes(weekday));

  if (activeRules.length === 0) {
    return { tasksByDate, changed: false };
  }

  const dayTasks = [...(tasksByDate[dateKey] ?? [])];
  let changed = false;

  for (const rule of activeRules) {
    if (dayTasks.some((task) => task.recurringRuleId === rule.id)) {
      continue;
    }

    dayTasks.unshift(createTask(rule.text, rule.id, rule.fishMinutes));
    changed = true;
  }

  if (!changed) {
    return { tasksByDate, changed: false };
  }

  return {
    tasksByDate: {
      ...tasksByDate,
      [dateKey]: dayTasks,
    },
    changed: true,
  };
}

function notifyDueRules(tasksByDate, rules, date) {
  if (!Notification.isSupported()) {
    return;
  }

  const dateKey = toDateKey(date);
  const timeKey = toTimeKey(date);
  const weekday = date.getDay();
  const dayTasks = tasksByDate[dateKey] ?? [];

  for (const rule of rules) {
    if (!rule.reminderTime || rule.reminderTime !== timeKey || !rule.weekdays.includes(weekday)) {
      continue;
    }

    const reminderKey = `${dateKey}:${rule.id}:${timeKey}`;
    if (deliveredReminderKeys.has(reminderKey)) {
      continue;
    }

    const task = dayTasks.find((item) => item.recurringRuleId === rule.id);
    if (task?.completed) {
      deliveredReminderKeys.add(reminderKey);
      continue;
    }

    deliveredReminderKeys.add(reminderKey);
    new Notification({
      title: 'Daily 提醒',
      body: rule.text,
      silent: false,
    }).show();
  }
}

async function syncRecurringTasksAndReminders() {
  try {
    const now = new Date();
    const store = await readTasks();
    const { tasksByDate, changed } = applyRecurringRulesForDate(
      store.tasksByDate,
      store.recurringRules,
      now,
    );
    const nextStore = changed ? await writeTasks({ ...store, tasksByDate }) : { ...store, tasksByDate };
    const todayTasks = nextStore.tasksByDate[toDateKey(now)] ?? [];

    notifyDueRules(nextStore.tasksByDate, nextStore.recurringRules, now);
    updateBadgeIndicators(todayTasks.filter((task) => !task.completed).length);
  } catch (error) {
    console.error('Failed to sync recurring reminders:', error);
  }
}

function startReminderScheduler() {
  if (reminderTimer) {
    return;
  }

  void syncRecurringTasksAndReminders();
  reminderTimer = setInterval(syncRecurringTasksAndReminders, 60 * 1000);
}

function updateBadgeIndicators(count) {
  const nextCount = Number(count);
  pendingBadgeCount = Number.isFinite(nextCount) ? Math.max(0, Math.floor(nextCount)) : 0;

  if (process.platform === 'darwin' && app.dock) {
    app.dock.setBadge(pendingBadgeCount > 0 ? String(pendingBadgeCount) : '');
  }

  if (tray) {
    tray.setTitle(pendingBadgeCount > 0 ? String(pendingBadgeCount) : '');
    tray.setToolTip(
      pendingBadgeCount > 0 ? `Daily - ${pendingBadgeCount} 个待办` : 'Daily',
    );
  }
}

function setDockIcon() {
  if (process.platform === 'darwin' && app.dock && isDev) {
    app.dock.setIcon(iconPath);
  }
}

function showMainWindow() {
  const window = createWindow();

  if (window.isMinimized()) {
    window.restore();
  }

  window.show();
  window.focus();
  lockWidgetPosition(1200);
}

function sendToMainWindow(channel, payload) {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }

  const contents = mainWindow.webContents;
  if (contents.isLoadingMainFrame()) {
    contents.once('did-finish-load', () => {
      if (!contents.isDestroyed()) {
        contents.send(channel, payload);
      }
    });
    return;
  }

  contents.send(channel, payload);
}

// 从桌面卡片进来时，详情开在卡片所在的那块屏上，而不是主屏
function showMainWindowFromWidget() {
  const window = createWindow();

  if (widgetWindow && !widgetWindow.isDestroyed()) {
    const widgetDisplay = screen.getDisplayMatching(widgetWindow.getBounds());
    const mainDisplay = screen.getDisplayMatching(window.getBounds());

    if (widgetDisplay.id !== mainDisplay.id) {
      const area = widgetDisplay.workArea;
      const [width, height] = window.getSize();
      window.setPosition(
        Math.round(area.x + Math.max(0, (area.width - width) / 2)),
        Math.round(area.y + Math.max(0, (area.height - height) / 2)),
      );
    }
  }

  if (window.isMinimized()) {
    window.restore();
  }

  window.show();
  window.focus();

  // 系统把焦点切到这块屏时，会顺手把卡片一起拖过去；这里把它按回原位
  lockWidgetPosition();
}

function distanceToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSquared = dx * dx + dy * dy;
  const t =
    lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lengthSquared));
  const closestX = x1 + t * dx;
  const closestY = y1 + t * dy;

  return Math.hypot(px - closestX, py - closestY);
}

function createTrayIcon() {
  const size = 36;
  const scaleFactor = 2;
  const buffer = Buffer.alloc(size * size * 4);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const index = (y * size + x) * 4;
      const centerX = x + 0.5;
      const centerY = y + 0.5;
      const boxLeft = 6;
      const boxTop = 6;
      const boxRight = 30;
      const boxBottom = 30;
      const radius = 5;
      const cornerX = Math.max(boxLeft + radius, Math.min(centerX, boxRight - radius));
      const cornerY = Math.max(boxTop + radius, Math.min(centerY, boxBottom - radius));
      const isInRoundedBox =
        centerX >= boxLeft &&
        centerX <= boxRight &&
        centerY >= boxTop &&
        centerY <= boxBottom &&
        Math.hypot(centerX - cornerX, centerY - cornerY) <= radius;
      const isInCheck =
        distanceToSegment(centerX, centerY, 11, 18.5, 16, 23.5) <= 2.8 ||
        distanceToSegment(centerX, centerY, 16, 23.5, 26, 13.5) <= 2.8;

      buffer[index] = 0;
      buffer[index + 1] = 0;
      buffer[index + 2] = 0;
      buffer[index + 3] = isInRoundedBox && !isInCheck ? 255 : 0;
    }
  }

  const trayIcon = nativeImage.createFromBitmap(buffer, {
    width: size,
    height: size,
    scaleFactor,
  });
  trayIcon.setTemplateImage(true);

  return trayIcon;
}

function refreshTrayMenu() {
  if (!tray) {
    return;
  }

  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: '打开 Daily', click: showMainWindow },
      {
        label: '桌面卡片',
        type: 'checkbox',
        checked: Boolean(widgetWindow && !widgetWindow.isDestroyed()),
        click: (item) => {
          void setWidgetVisible(item.checked);
        },
      },
      {
        label: '卡片浮在最上层',
        type: 'checkbox',
        checked: widgetAlwaysOnTop,
        enabled: Boolean(widgetWindow && !widgetWindow.isDestroyed()),
        click: (item) => {
          void persistWidgetLevel(item.checked);
        },
      },
      { type: 'separator' },
      { label: '退出', click: () => app.quit() },
    ]),
  );
}

function createTray() {
  if (process.platform !== 'darwin' || tray) {
    return;
  }

  tray = new Tray(createTrayIcon());
  refreshTrayMenu();
  tray.on('click', showMainWindow);
  updateBadgeIndicators(pendingBadgeCount);
}

function createWindow(shouldShow = true) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    return mainWindow;
  }

  mainWindow = new BrowserWindow({
    width: 420,
    height: 700,
    minWidth: 400,
    minHeight: 600,
    title: 'Daily',
    icon: iconPath,
    backgroundColor: '#f2f8f6',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 18, y: 18 },
    show: shouldShow,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  loadRenderer(mainWindow);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  return mainWindow;
}

function loadRenderer(window, query) {
  if (isDev) {
    const url = new URL(process.env.VITE_DEV_SERVER_URL);
    for (const [key, value] of Object.entries(query ?? {})) {
      url.searchParams.set(key, value);
    }
    window.loadURL(url.toString());
    return;
  }

  window.loadFile(path.join(__dirname, '../dist/index.html'), { query: query ?? {} });
}

/* ---------------- 桌面卡片 ---------------- */

const WIDGET_SIZE = {
  expanded: { width: 232, height: 236 },
  collapsed: { width: 192, height: 68 },
};

let widgetCollapsed = false;
let widgetAlwaysOnTop = false;

async function readWidgetState() {
  try {
    const raw = await fs.readFile(widgetStatePath, 'utf8');
    const parsed = JSON.parse(raw);
    const state = {};
    if (Number.isFinite(parsed?.x) && Number.isFinite(parsed?.y)) {
      state.x = Math.round(parsed.x);
      state.y = Math.round(parsed.y);
    }
    if (typeof parsed?.collapsed === 'boolean') {
      state.collapsed = parsed.collapsed;
    }
    return state;
  } catch {
    // First run or broken state: fall back to the default corner.
  }

  return null;
}

let widgetBoundsTimer = null;
// 卡片「应该待在哪」。macOS 在切换激活屏幕 / 空间时，会把挂在所有空间上的窗口
// 顺带挪到当前屏幕，窗口自己并不知道发生了位移，所以需要一个锚点把它按回去。
let widgetAnchor = null;
let widgetAnchorLockUntil = 0;
let widgetAnimating = false;

function saveWidgetBounds() {
  if (!widgetWindow || widgetWindow.isDestroyed()) {
    return;
  }

  if (widgetBoundsTimer) {
    clearTimeout(widgetBoundsTimer);
  }

  widgetBoundsTimer = setTimeout(async () => {
    if (!widgetWindow || widgetWindow.isDestroyed()) {
      return;
    }
    // 存锚点而不是当前坐标：万一窗口已经被系统挪走，别把错误位置写进去
    const [x, y] = widgetAnchor
      ? [widgetAnchor.x, widgetAnchor.y]
      : widgetWindow.getPosition();
    try {
      await fs.mkdir(userDataPath, { recursive: true });
      await fs.writeFile(
        widgetStatePath,
        JSON.stringify({ x, y, collapsed: widgetCollapsed }),
        'utf8',
      );
    } catch (error) {
      console.error('Failed to save widget bounds:', error);
    }
  }, 400);
}

// 把卡片按回锚点。返回是否真的挪了
function restoreWidgetPosition() {
  if (!widgetWindow || widgetWindow.isDestroyed() || !widgetAnchor) {
    return false;
  }

  const [x, y] = widgetWindow.getPosition();
  if (Math.abs(x - widgetAnchor.x) <= 1 && Math.abs(y - widgetAnchor.y) <= 1) {
    return false;
  }

  widgetWindow.setPosition(widgetAnchor.x, widgetAnchor.y, false);
  return true;
}

// 打开详情窗口时，系统会顺手把卡片挪到被激活的那块屏。
// 这段时间内窗口报的位移不算「用户拖动」，一律按回锚点。
function lockWidgetPosition(duration = 3000) {
  if (!widgetAnchor) {
    return;
  }

  widgetAnchorLockUntil = Date.now() + duration;
  restoreWidgetPosition();

  for (const delay of [60, 180, 420, 900, 1500, 2200, 3000]) {
    setTimeout(restoreWidgetPosition, delay);
  }
}

// 只有真的被挪走了才进入「按住」状态，避免正常拖动被吞掉
function guardWidgetPosition() {
  if (restoreWidgetPosition()) {
    lockWidgetPosition(1500);
  }
}

function handleWidgetMoved() {
  if (!widgetWindow || widgetWindow.isDestroyed()) {
    return;
  }

  // 收起 / 展开时窗口在动画，中间的坐标不作数
  if (widgetAnimating) {
    return;
  }

  const bounds = widgetWindow.getBounds();
  const locked = Date.now() < widgetAnchorLockUntil;
  // 用户拖动时窗口是跟着光标一点点挪的；系统搬家则是一瞬间跳到别的屏，
  // 光标还留在原来那块屏上。用这个区分「人拖的」和「系统挪的」。
  const jumpedFar = widgetAnchor
    ? Math.hypot(bounds.x - widgetAnchor.x, bounds.y - widgetAnchor.y) > 120
    : false;

  if (locked || (jumpedFar && !isCursorInsideWidget(bounds))) {
    restoreWidgetPosition();
    return;
  }

  widgetAnchor = { x: bounds.x, y: bounds.y };
  saveWidgetBounds();
}

function isCursorInsideWidget(bounds) {
  const point = screen.getCursorScreenPoint();
  return (
    point.x >= bounds.x &&
    point.x <= bounds.x + bounds.width &&
    point.y >= bounds.y &&
    point.y <= bounds.y + bounds.height
  );
}

// 卡片有两种状态：
// 置顶（floating）—— 只在当前桌面浮于其它窗口之上，适合一直盯着倒计时；
// 桌面层（normal）—— 和普通窗口同级，被办公窗口自然盖住，像桌面组件。
// 两种状态都只固定在同一个桌面，绝不「所有空间可见」——否则切换桌面时
// 卡片会一直跟着跑，挡住别的窗口，也影响点卡片打开详情时的定位。
function applyWidgetLevel(always) {
  widgetAlwaysOnTop = Boolean(always);

  if (widgetWindow && !widgetWindow.isDestroyed()) {
    widgetWindow.setAlwaysOnTop(widgetAlwaysOnTop, widgetAlwaysOnTop ? 'floating' : 'normal');
    widgetWindow.setVisibleOnAllWorkspaces(false);
  }

  refreshTrayMenu();
  return widgetAlwaysOnTop;
}

async function persistWidgetLevel(always) {
  applyWidgetLevel(always);

  try {
    const work = await readWork();
    if (work.settings.widgetAlwaysOnTop === Boolean(always)) {
      return;
    }
    work.settings = { ...work.settings, widgetAlwaysOnTop: Boolean(always) };
    work.settingsUpdatedAt = new Date().toISOString();
    await writeWork(work);
  } catch (error) {
    console.error('Failed to persist widget level:', error);
  }
}

// 换屏 / 拔掉外接屏后，恢复的位置可能落在屏幕外，夹回最近的显示器
function clampWidgetPosition(x, y, width, height) {
  const area = screen.getDisplayNearestPoint({ x, y }).workArea;
  return {
    x: Math.min(Math.max(Math.round(x), area.x), area.x + area.width - width),
    y: Math.min(Math.max(Math.round(y), area.y), area.y + area.height - height),
  };
}

async function createWidgetWindow() {
  if (widgetWindow && !widgetWindow.isDestroyed()) {
    return widgetWindow;
  }

  const [saved, work] = await Promise.all([readWidgetState(), readWork()]);
  const area = screen.getPrimaryDisplay().workArea;
  widgetCollapsed = Boolean(saved?.collapsed);
  widgetAlwaysOnTop = Boolean(work.settings.widgetAlwaysOnTop);
  const size = widgetCollapsed ? WIDGET_SIZE.collapsed : WIDGET_SIZE.expanded;
  const { width, height } = size;
  const { x, y } = clampWidgetPosition(
    saved?.x ?? area.x + area.width - width - 24,
    saved?.y ?? area.y + area.height - height - 24,
    width,
    height,
  );

  widgetWindow = new BrowserWindow({
    width,
    height,
    x,
    y,
    frame: false,
    transparent: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    show: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  widgetWindow.setAlwaysOnTop(widgetAlwaysOnTop, widgetAlwaysOnTop ? 'floating' : 'normal');
  // 固定在创建时所在的桌面，不跟随切换空间（系统日历组件也是单桌面行为）
  widgetWindow.setVisibleOnAllWorkspaces(false);
  widgetAnchor = { x, y };
  widgetAnimating = false;
  loadRenderer(widgetWindow, { widget: '1' });

  widgetWindow.once('ready-to-show', () => {
    widgetWindow?.showInactive();
  });

  widgetWindow.on('moved', handleWidgetMoved);
  widgetWindow.on('closed', () => {
    widgetWindow = null;
    widgetAnchor = null;
    refreshTrayMenu();
  });

  return widgetWindow;
}

async function setWidgetVisible(visible) {
  if (visible) {
    const window = await createWidgetWindow();
    if (window.isMinimized()) {
      window.restore();
    }
    window.showInactive();
    refreshTrayMenu();
    return true;
  }

  if (widgetWindow && !widgetWindow.isDestroyed()) {
    widgetWindow.close();
  }
  refreshTrayMenu();
  return false;
}

function setWidgetCollapsed(collapsed) {
  widgetCollapsed = Boolean(collapsed);

  if (!widgetWindow || widgetWindow.isDestroyed()) {
    return widgetCollapsed;
  }

  const bounds = widgetWindow.getBounds();
  const size = widgetCollapsed ? WIDGET_SIZE.collapsed : WIDGET_SIZE.expanded;
  const area = screen.getDisplayMatching(bounds).workArea;
  // 右下角保持不动，收起 / 展开时卡片不会跑位；再夹回屏幕内
  const x = Math.min(
    Math.max(Math.round(bounds.x + bounds.width - size.width), area.x),
    area.x + area.width - size.width,
  );
  const y = Math.min(
    Math.max(Math.round(bounds.y + bounds.height - size.height), area.y),
    area.y + area.height - size.height,
  );
  widgetAnimating = true;
  widgetWindow.setBounds({ x, y, width: size.width, height: size.height }, true);
  widgetAnchor = { x, y };
  saveWidgetBounds();

  // 动画结束后再确认一次位置，动画期间的 moved 事件不参与锚点计算
  setTimeout(() => {
    widgetAnimating = false;
    if (!widgetWindow || widgetWindow.isDestroyed()) {
      return;
    }
    widgetWindow.setPosition(x, y, false);
  }, 360);

  return widgetCollapsed;
}

function setWidgetAlwaysOnTop(always) {
  return applyWidgetLevel(always);
}

/* ---------------- 周报 ---------------- */

function getIsoWeekLabel(date) {
  const target = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNumber = target.getUTCDay() || 7;
  target.setUTCDate(target.getUTCDate() + 4 - dayNumber);
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((target - yearStart) / 86400000 + 1) / 7);

  return `${target.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

function weeklyScriptDir() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'weekly-report');
  }
  return path.join(__dirname, '../scripts/weekly-report');
}

// 周报采集配置放在用户数据目录，随包的那份只作为首次生成的默认模板。
// 这样升级 App 不会覆盖用户自己维护的项目列表，脚本也统一读这一份。
async function ensureWeeklyConfig() {
  try {
    await fs.access(weeklyConfigPath);
    return;
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      console.error('Failed to access weekly config:', error);
      return;
    }
  }

  try {
    const template = await fs.readFile(path.join(weeklyScriptDir(), 'config.json'), 'utf8');
    await fs.mkdir(path.dirname(weeklyConfigPath), { recursive: true });
    await fs.writeFile(weeklyConfigPath, template, 'utf8');
  } catch (error) {
    console.error('Failed to seed weekly config:', error);
  }
}

async function loadWeeklyConfigFile() {
  await ensureWeeklyConfig();
  try {
    const content = await fs.readFile(weeklyConfigPath, 'utf8');
    const config = JSON.parse(content);
    if (!config || typeof config !== 'object' || Array.isArray(config)) {
      return { path: weeklyConfigPath, content, config: null, error: '配置格式不对，根节点应是对象' };
    }
    return { path: weeklyConfigPath, content, config };
  } catch (error) {
    return {
      path: weeklyConfigPath,
      content: '',
      config: null,
      error: error?.code === 'ENOENT' ? '配置文件不存在' : `读取配置失败：${error.message}`,
    };
  }
}

async function saveWeeklyConfigFile(content) {
  if (typeof content !== 'string' || !content.trim()) {
    return { ok: false, error: '配置内容不能为空' };
  }

  let config;
  try {
    config = JSON.parse(content);
  } catch (error) {
    return { ok: false, error: `JSON 格式有误：${error.message}` };
  }
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    return { ok: false, error: '配置根节点必须是 JSON 对象' };
  }
  if (
    config.projects !== undefined &&
    !Array.isArray(config.projects) &&
    (typeof config.projects !== 'object' || config.projects === null)
  ) {
    return { ok: false, error: 'projects 必须是对象或数组' };
  }

  await ensureWeeklyConfig();
  const tmpPath = `${weeklyConfigPath}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await fs.mkdir(path.dirname(weeklyConfigPath), { recursive: true });
    await fs.writeFile(tmpPath, `${JSON.stringify(config, null, 2)}\n`, 'utf8');
    await fs.rename(tmpPath, weeklyConfigPath);
  } catch (error) {
    await fs.unlink(tmpPath).catch(() => {});
    throw error;
  }

  return { ok: true, path: weeklyConfigPath, config };
}

async function resetWeeklyConfigFile() {
  const template = await fs.readFile(path.join(weeklyScriptDir(), 'config.json'), 'utf8');
  await fs.mkdir(path.dirname(weeklyConfigPath), { recursive: true });
  await fs.writeFile(weeklyConfigPath, template, 'utf8');
  return loadWeeklyConfigFile();
}

// AI 提示词模板外置，升级 App 不覆盖用户自己的写作要求。
// 随包默认升级时（例如新增按 change type 归纳的规则），只有用户没改过的文件才跟随新默认。
function sha256Text(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

// 0.3.10～0.3.18 的随包默认提示词：老版本没有 state 文件，用哈希判断用户是否原样保留旧默认
const LEGACY_DEFAULT_PROMPT_HASHES = new Set([
  '16d785f80d81eba1e915af1789d09c4c6125f04217f3617e9de02aa7f39fabea',
]);

async function ensureWeeklyPrompt() {
  let template;
  try {
    template = await fs.readFile(path.join(weeklyScriptDir(), 'prompt.txt'), 'utf8');
  } catch (error) {
    console.error('Failed to read bundled weekly prompt:', error);
    return;
  }
  const defaultHash = sha256Text(template);

  let lastDefaultHash = null;
  try {
    const state = JSON.parse(await fs.readFile(weeklyPromptStatePath, 'utf8'));
    lastDefaultHash = typeof state?.defaultHash === 'string' ? state.defaultHash : null;
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      console.error('Failed to read weekly prompt state:', error);
    }
  }

  let current = null;
  try {
    current = await fs.readFile(weeklyPromptPath, 'utf8');
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      console.error('Failed to access weekly prompt:', error);
      return;
    }
  }

  const currentHash = current === null ? null : sha256Text(current);
  const untouched =
    current === null ||
    current === template ||
    (lastDefaultHash !== null && currentHash === lastDefaultHash) ||
    LEGACY_DEFAULT_PROMPT_HASHES.has(currentHash);

  try {
    await fs.mkdir(userDataPath, { recursive: true });
    if (untouched && current !== template) {
      await fs.writeFile(weeklyPromptPath, template, 'utf8');
    }
    if (lastDefaultHash !== defaultHash) {
      await fs.writeFile(
        weeklyPromptStatePath,
        `${JSON.stringify({ defaultHash }, null, 2)}\n`,
        'utf8',
      );
    }
  } catch (error) {
    console.error('Failed to seed weekly prompt:', error);
  }
}

async function loadWeeklyPromptFile() {
  await ensureWeeklyPrompt();
  try {
    return { path: weeklyPromptPath, content: await fs.readFile(weeklyPromptPath, 'utf8') };
  } catch (error) {
    return {
      path: weeklyPromptPath,
      content: '',
      error: error?.code === 'ENOENT' ? '提示词文件不存在' : `读取提示词失败：${error.message}`,
    };
  }
}

async function saveWeeklyPromptFile(content) {
  if (typeof content !== 'string' || !content.trim()) {
    return { ok: false, error: '提示词不能为空' };
  }
  await ensureWeeklyPrompt();
  const tmpPath = `${weeklyPromptPath}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await fs.mkdir(userDataPath, { recursive: true });
    await fs.writeFile(tmpPath, content, 'utf8');
    await fs.rename(tmpPath, weeklyPromptPath);
  } catch (error) {
    await fs.unlink(tmpPath).catch(() => {});
    return { ok: false, error: `保存失败：${error.message}` };
  }
  return { ok: true, path: weeklyPromptPath };
}

async function resetWeeklyPromptFile() {
  const template = await fs.readFile(path.join(weeklyScriptDir(), 'prompt.txt'), 'utf8');
  await fs.mkdir(userDataPath, { recursive: true });
  await fs.writeFile(weeklyPromptPath, template, 'utf8');
  return loadWeeklyPromptFile();
}

async function readAiKeyStatus() {
  let key = '';
  try {
    key = (await fs.readFile(aiKeyPath, 'utf8')).trim();
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      return { configured: false, tail: '', error: `读取 Key 失败：${error.message}` };
    }
  }
  if (!key) {
    key = String(process.env.DAILY_AI_API_KEY || process.env.CODEBUDDY_API_KEY || '').trim();
  }
  return {
    configured: Boolean(key),
    tail: key ? `••••${key.slice(-4)}` : '',
  };
}

async function saveAiKeyFile(key) {
  if (typeof key !== 'string') {
    return { ok: false, configured: false, error: 'Key 格式不对' };
  }
  const trimmed = key.trim();
  if (trimmed.length < 8 || /\s/.test(trimmed)) {
    return { ok: false, configured: false, error: 'Key 看起来不完整，请重新粘贴' };
  }
  const tmpPath = `${aiKeyPath}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await fs.mkdir(userDataPath, { recursive: true });
    await fs.writeFile(tmpPath, trimmed, { encoding: 'utf8', mode: 0o600 });
    await fs.chmod(tmpPath, 0o600);
    await fs.rename(tmpPath, aiKeyPath);
    await fs.chmod(aiKeyPath, 0o600);
  } catch (error) {
    await fs.unlink(tmpPath).catch(() => {});
    return { ok: false, configured: false, error: `保存失败：${error.message}` };
  }
  return { ok: true, ...(await readAiKeyStatus()) };
}

async function clearAiKeyFile() {
  await fs.unlink(aiKeyPath).catch((error) => {
    if (error?.code !== 'ENOENT') {
      console.error('Failed to remove ai key:', error);
    }
  });
  return readAiKeyStatus();
}

async function readWeeklyConfig() {
  const home = os.homedir();
  const scriptDir = weeklyScriptDir();
  const fallback = {
    script: path.join(scriptDir, 'generate-weekly-report.sh'),
    vaultDir: path.join(home, 'work/vault/周报'),
    rawDir: path.join(userDataPath, 'weekly-reports/raw'),
    configPath: weeklyConfigPath,
    config: null,
  };

  const { config } = await loadWeeklyConfigFile();
  if (!config) {
    return fallback;
  }

  const vaultDir = config?.reportDir
    ? config.reportDir
    : path.join(config?.obsidian?.vaultPath || path.join(home, 'work/vault'), config?.obsidian?.folder || '周报');

  return {
    ...fallback,
    vaultDir,
    config,
  };
}

async function readWeeklySnapshot() {
  const { vaultDir, rawDir, configPath, config } = await readWeeklyConfig();
  const currentLabel = getIsoWeekLabel(new Date());
  const projectNames = Array.isArray(config?.projects)
    ? config.projects.map((item) => item.displayName || item.key).filter(Boolean)
    : config?.projects && typeof config.projects === 'object'
      ? Object.keys(config.projects)
      : [];
  const base = {
    configPath,
    projectNames,
    weekLabel: currentLabel,
    generatedAt: '',
    isCurrentWeek: false,
    weeks: [],
  };
  let weeks = [];

  try {
    weeks = (await fs.readdir(vaultDir))
      .filter((file) => /^\d{4}-W\d{2}\.md$/.test(file))
      .map((file) => file.replace(/\.md$/, ''))
      .sort();
  } catch (error) {
    return {
      ...base,
      available: false,
      mdPath: '',
      mdContent: '',
      rawPath: '',
      rawContent: '',
      error: error?.code === 'ENOENT' ? '还没找到周报目录' : '读取周报目录失败',
    };
  }

  if (weeks.length === 0) {
    return {
      ...base,
      available: false,
      mdPath: '',
      mdContent: '',
      rawPath: '',
      rawContent: '',
      error: '还没有生成过周报',
    };
  }

  const weekLabel = weeks[weeks.length - 1];
  const mdPath = path.join(vaultDir, `${weekLabel}.md`);
  const rawPath = path.join(rawDir, `${weekLabel}.json`);
  let mdContent = '';
  let rawContent = '';
  let generatedAt = '';

  try {
    mdContent = await fs.readFile(mdPath, 'utf8');
    generatedAt = (await fs.stat(mdPath)).mtime.toISOString();
  } catch (error) {
    console.error('Failed to read weekly markdown:', error);
  }

  try {
    rawContent = await fs.readFile(rawPath, 'utf8');
  } catch {
    rawContent = '';
  }

  return {
    ...base,
    available: Boolean(mdContent),
    weekLabel,
    mdPath,
    mdContent,
    rawPath,
    rawContent,
    generatedAt,
    isCurrentWeek: weekLabel === currentLabel,
    weeks: weeks.slice(-8).reverse(),
  };
}

async function generateWeeklyReport() {
  const { script } = await readWeeklyConfig();

  try {
    await fs.access(script);
  } catch {
    return { ok: false, output: `没找到周报脚本：${script}` };
  }

  return new Promise((resolve) => {
    execFile(
      '/bin/bash',
      [script],
      {
        timeout: 360000,
        maxBuffer: 8 * 1024 * 1024,
        // 子进程不需要 stdin；关闭 pipe 可避免 CLI 读取非阻塞 stdin 时偶发 EAGAIN
        stdio: ['ignore', 'pipe', 'pipe'],
        env: {
          ...process.env,
          PATH: [
            '/usr/local/bin',
            '/opt/homebrew/bin',
            path.join(os.homedir(), '.local/bin'),
            '/usr/bin',
            '/bin',
            '/usr/sbin',
            '/sbin',
            process.env.PATH || '',
          ].join(':'),
        },
      },
      (error, stdout, stderr) => {
        const output = [stdout, stderr]
          .filter((chunk) => typeof chunk === 'string' && chunk.trim())
          .join('\n')
          .trim();
        const mdPath = stdout
          .split('\n')
          .map((line) => line.trim())
          .filter((line) => line.endsWith('.md'))
          .pop();

        resolve({
          ok: !error,
          output: output || (error ? error.message : '完成，但没有输出'),
          mdPath,
        });
      },
    );
  });
}

const defaultWeeklySchedule = {
  enabled: false,
  weekday: 5,
  hour: 16,
  minute: 0,
  lastRunKey: '',
};

function normalizeWeeklySchedule(data) {
  const source = data && typeof data === 'object' ? data : {};
  const weekday = Number(source.weekday);
  const hour = Number(source.hour);
  const minute = Number(source.minute);
  return {
    enabled: Boolean(source.enabled),
    weekday: Number.isInteger(weekday) && weekday >= 0 && weekday <= 6 ? weekday : 5,
    hour: Number.isInteger(hour) && hour >= 0 && hour <= 23 ? hour : 16,
    minute: Number.isInteger(minute) && minute >= 0 && minute <= 59 ? minute : 0,
    lastRunKey: typeof source.lastRunKey === 'string' ? source.lastRunKey : '',
  };
}

async function readWeeklySchedule() {
  try {
    const raw = await fs.readFile(weeklySchedulePath, 'utf8');
    return normalizeWeeklySchedule(JSON.parse(raw));
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      console.error('Failed to read weekly schedule:', error);
    }
    return { ...defaultWeeklySchedule };
  }
}

async function persistWeeklySchedule(data) {
  const normalized = normalizeWeeklySchedule(data);
  const tmpPath = `${weeklySchedulePath}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await fs.mkdir(userDataPath, { recursive: true });
    await fs.writeFile(tmpPath, `${JSON.stringify(normalized, null, 2)}\n`, 'utf8');
    await fs.rename(tmpPath, weeklySchedulePath);
  } catch (error) {
    await fs.unlink(tmpPath).catch(() => {});
    throw error;
  }
  return normalized;
}

async function writeWeeklySchedule(data) {
  const normalized = await persistWeeklySchedule(data);
  startWeeklySchedule();
  return normalized;
}

async function checkWeeklySchedule() {
  if (weeklyScheduleRunning) {
    return;
  }
  const schedule = await readWeeklySchedule();
  if (!schedule.enabled) {
    return;
  }

  const now = new Date();
  if (
    now.getDay() !== schedule.weekday ||
    now.getHours() !== schedule.hour ||
    now.getMinutes() !== schedule.minute
  ) {
    return;
  }

  const weekKey = getIsoWeekLabel(now);
  if (schedule.lastRunKey === weekKey) {
    return;
  }

  weeklyScheduleRunning = true;
  try {
    await persistWeeklySchedule({ ...schedule, lastRunKey: weekKey });
    const result = await generateWeeklyReport();
    if (Notification.isSupported()) {
      new Notification({
        title: result.ok ? '周报已自动生成' : '周报自动生成失败',
        body: result.ok ? result.mdPath || weekKey : String(result.output || '').slice(0, 140),
      }).show();
    }
  } catch (error) {
    console.error('Weekly schedule run failed:', error);
  } finally {
    weeklyScheduleRunning = false;
  }
}

function startWeeklySchedule() {
  if (weeklyScheduleTimer) {
    clearInterval(weeklyScheduleTimer);
  }
  weeklyScheduleTimer = setInterval(() => void checkWeeklySchedule(), 60 * 1000);
  void checkWeeklySchedule();
}

ipcMain.handle('tasks:load', readTasks);
ipcMain.handle('tasks:save', (_event, tasksByDate) => writeTasks(tasksByDate));
ipcMain.handle('diary:load', readDiaries);
ipcMain.handle('diary:save', (_event, diariesByDate) => writeDiaries(diariesByDate));
ipcMain.handle('work:load', readWork);
ipcMain.handle('work:save', (event, data) => writeWork(data, event.sender.id));
ipcMain.handle('backup:export', (_event, backup) => exportBackup(backup));
ipcMain.handle('backup:import', importBackup);
ipcMain.handle('work:export-csv', (_event, csv) => exportOvertimeCsv(csv));
ipcMain.handle('settings:autoLaunch:get', getAutoLaunchEnabled);
ipcMain.handle('settings:autoLaunch:set', (_event, enabled) => setAutoLaunchEnabled(enabled));
ipcMain.handle('dock:set-badge', (_event, count) => updateBadgeIndicators(count));
ipcMain.handle('window:open-main', (_event, options) => {
  showMainWindowFromWidget();
  const view = options && typeof options.view === 'string' ? options.view : 'today';
  sendToMainWindow('app:navigate', view);
  return true;
});
ipcMain.handle('widget:get-state', () => ({ collapsed: widgetCollapsed }));
ipcMain.handle('widget:set-collapsed', (_event, collapsed) => setWidgetCollapsed(collapsed));
ipcMain.handle('widget:set-visible', (_event, visible) => setWidgetVisible(visible));
ipcMain.handle('widget:set-always-on-top', (_event, always) => setWidgetAlwaysOnTop(always));
ipcMain.handle('widget:close', () => {
  if (widgetWindow && !widgetWindow.isDestroyed()) {
    widgetWindow.close();
  }
});
ipcMain.handle('weekly:read', readWeeklySnapshot);
ipcMain.handle('weekly:generate', generateWeeklyReport);
ipcMain.handle('weekly:config:load', loadWeeklyConfigFile);
ipcMain.handle('weekly:config:save', (_event, content) => saveWeeklyConfigFile(content));
ipcMain.handle('weekly:config:reset', resetWeeklyConfigFile);
ipcMain.handle('weekly:prompt:load', loadWeeklyPromptFile);
ipcMain.handle('weekly:prompt:save', (_event, content) => saveWeeklyPromptFile(content));
ipcMain.handle('weekly:prompt:reset', resetWeeklyPromptFile);
ipcMain.handle('weekly:schedule:get', readWeeklySchedule);
ipcMain.handle('weekly:schedule:save', (_event, data) => writeWeeklySchedule(data));
ipcMain.handle('ai-key:status', readAiKeyStatus);
ipcMain.handle('ai-key:save', (_event, key) => saveAiKeyFile(key));
ipcMain.handle('ai-key:clear', clearAiKeyFile);
ipcMain.handle('profile:load', readProfile);
ipcMain.handle('profile:save', (event, data) => writeProfile(data, event.sender.id));
ipcMain.handle('sync:load-settings', readSyncSettings);
ipcMain.handle('sync:save-settings', (_event, data) => writeSyncSettings(data));
ipcMain.handle('system:open-path', (_event, target) => {
  if (typeof target === 'string' && target) {
    return shell.openPath(target);
  }
  return '';
});
ipcMain.handle('system:copy-text', (_event, text) => clipboard.writeText(String(text ?? '')));
ipcMain.handle('system:open-url', (_event, url) => {
  if (typeof url === 'string' && /^https:\/\//.test(url)) {
    return shell.openExternal(url);
  }
  return Promise.resolve();
});

if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (app.isReady()) {
      showMainWindow();
    }
  });

  app.whenReady().then(async () => {
    setDockIcon();
    createTray();
    startReminderScheduler();
    startWeeklySchedule();
    await ensureWeeklyConfig();
    await ensureWeeklyPrompt();

    createWindow(!app.getLoginItemSettings().wasOpenedAsHidden);

    const work = await readWork();
    if (work.settings.widgetEnabled) {
      await createWidgetWindow();
    }
    refreshTrayMenu();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      } else {
        showMainWindow();
      }
    });

    // 主窗口每次抢到焦点，系统都可能顺手把卡片带到它那块屏；发现被挪了就按住
    app.on('browser-window-focus', (_event, window) => {
      if (window && window === mainWindow) {
        guardWidgetPosition();
      }
    });

    // 插拔显示器或改分辨率后，把卡片夹回最近的屏幕内
    screen.on('display-metrics-changed', () => {
      if (!widgetWindow || widgetWindow.isDestroyed() || !widgetAnchor) {
        return;
      }
      const bounds = widgetWindow.getBounds();
      const next = clampWidgetPosition(widgetAnchor.x, widgetAnchor.y, bounds.width, bounds.height);
      widgetAnchor = next;
      widgetWindow.setPosition(next.x, next.y, false);
      saveWidgetBounds();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
