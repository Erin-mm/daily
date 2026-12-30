const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('todoStore', {
  loadTasks: () => ipcRenderer.invoke('tasks:load'),
  saveTasks: (tasksByDate) => ipcRenderer.invoke('tasks:save', tasksByDate),
  loadDiaries: () => ipcRenderer.invoke('diary:load'),
  saveDiaries: (diariesByDate) => ipcRenderer.invoke('diary:save', diariesByDate),
  exportBackup: (backup) => ipcRenderer.invoke('backup:export', backup),
  importBackup: () => ipcRenderer.invoke('backup:import'),
  getAutoLaunch: () => ipcRenderer.invoke('settings:autoLaunch:get'),
  setAutoLaunch: (enabled) => ipcRenderer.invoke('settings:autoLaunch:set', enabled),
  setDockBadge: (count) => ipcRenderer.invoke('dock:set-badge', count),
});

contextBridge.exposeInMainWorld('dailyDesktop', {
  loadWork: () => ipcRenderer.invoke('work:load'),
  saveWork: (data) => ipcRenderer.invoke('work:save', data),
  onWorkChanged: (listener) => {
    const handler = (_event, data) => listener(data);
    ipcRenderer.on('work:changed', handler);
    return () => ipcRenderer.removeListener('work:changed', handler);
  },
  loadProfile: () => ipcRenderer.invoke('profile:load'),
  saveProfile: (data) => ipcRenderer.invoke('profile:save', data),
  loadSyncSettings: () => ipcRenderer.invoke('sync:load-settings'),
  saveSyncSettings: (data) => ipcRenderer.invoke('sync:save-settings', data),
  onProfileChanged: (listener) => {
    const handler = (_event, data) => listener(data);
    ipcRenderer.on('profile:changed', handler);
    return () => ipcRenderer.removeListener('profile:changed', handler);
  },
  openMainWindow: (options) => ipcRenderer.invoke('window:open-main', options),
  onNavigate: (listener) => {
    const handler = (_event, view) => listener(view);
    ipcRenderer.on('app:navigate', handler);
    return () => ipcRenderer.removeListener('app:navigate', handler);
  },
  closeWidget: () => ipcRenderer.invoke('widget:close'),
  getWidgetState: () => ipcRenderer.invoke('widget:get-state'),
  setWidgetCollapsed: (collapsed) => ipcRenderer.invoke('widget:set-collapsed', collapsed),
  setWidgetVisible: (visible) => ipcRenderer.invoke('widget:set-visible', visible),
  setWidgetAlwaysOnTop: (always) => ipcRenderer.invoke('widget:set-always-on-top', always),
  exportOvertimeCsv: (csv) => ipcRenderer.invoke('work:export-csv', csv),
  readWeekly: () => ipcRenderer.invoke('weekly:read'),
  generateWeekly: () => ipcRenderer.invoke('weekly:generate'),
  loadWeeklyConfig: () => ipcRenderer.invoke('weekly:config:load'),
  saveWeeklyConfig: (content) => ipcRenderer.invoke('weekly:config:save', content),
  resetWeeklyConfig: () => ipcRenderer.invoke('weekly:config:reset'),
  loadWeeklyPrompt: () => ipcRenderer.invoke('weekly:prompt:load'),
  saveWeeklyPrompt: (content) => ipcRenderer.invoke('weekly:prompt:save', content),
  resetWeeklyPrompt: () => ipcRenderer.invoke('weekly:prompt:reset'),
  getWeeklySchedule: () => ipcRenderer.invoke('weekly:schedule:get'),
  saveWeeklySchedule: (data) => ipcRenderer.invoke('weekly:schedule:save', data),
  getAiKeyStatus: () => ipcRenderer.invoke('ai-key:status'),
  saveAiKey: (key) => ipcRenderer.invoke('ai-key:save', key),
  clearAiKey: () => ipcRenderer.invoke('ai-key:clear'),
  openPath: (target) => ipcRenderer.invoke('system:open-path', target),
  openUrl: (url) => ipcRenderer.invoke('system:open-url', url),
  copyText: (text) => ipcRenderer.invoke('system:copy-text', text),
});
