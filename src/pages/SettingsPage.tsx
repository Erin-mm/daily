import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { getInitial, readAvatarFile } from '../lib/profile'
import {
  EMPTY_WEEKLY_SCHEDULE,
  clearAiKey,
  getAiKeyStatus,
  getWeeklySchedule,
  loadWeeklyConfig,
  loadWeeklyPrompt,
  resetWeeklyConfig,
  resetWeeklyPrompt,
  saveAiKey,
  saveWeeklyConfig,
  saveWeeklyPrompt,
  saveWeeklySchedule,
} from '../lib/weekly'
import type {
  AiKeyStatus,
  AppTheme,
  WeeklyConfigFile,
  WeeklyPromptFile,
  WeeklySchedule,
} from '../types/electron'
import { useTodo, type SettingsSection } from '../context/TodoContext'

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']
const pad2 = (value: number) => String(value).padStart(2, '0')

const MENU: { key: SettingsSection; title: string; subtitle: string }[] = [
  { key: 'basic', title: '基础设置', subtitle: '我的资料、工时工资与功能开关' },
  { key: 'appearance', title: '外观风格', subtitle: '挑一套顺眼的界面皮肤，随时可换' },
  { key: 'backup', title: '数据备份', subtitle: '导出或恢复本机数据' },
  { key: 'github', title: 'GitHub 同步', subtitle: '私有仓库同步与自动同步' },
  { key: 'weekly', title: '周报设置', subtitle: 'AI Key、定时、采集项目与提示词' },
  { key: 'comp', title: '调休设置', subtitle: '调休有效期与加班调休规则' },
]

function NumberField({
  value,
  min,
  max,
  suffix,
  onCommit,
}: {
  value: number
  min?: number
  max?: number
  suffix?: string
  onCommit: (value: number) => void
}) {
  const [draft, setDraft] = useState(String(value))

  useEffect(() => {
    setDraft(String(value))
  }, [value])

  return (
    <span className="number-field">
      <input
        type="number"
        min={min}
        max={max}
        value={draft}
        onChange={(event) => {
          const next = event.target.value
          setDraft(next)
          const numeric = Number(next)
          if (next.trim() && Number.isFinite(numeric)) {
            onCommit(numeric)
          }
        }}
        onBlur={() => setDraft(String(value))}
      />
      {suffix && <em>{suffix}</em>}
    </span>
  )
}

const THEME_OPTIONS: { key: AppTheme; name: string; tag: string; desc: string }[] = [
  { key: 'mint', name: '薄荷轻快', tag: '默认', desc: '薄荷奶白底，待办、状态、日记各一点跳色，轻快不腻' },
  { key: 'native', name: '静雅原生', tag: 'A', desc: '冷灰画布配白卡细线，钴蓝只标当前与完成，最耐看' },
  { key: 'journal', name: '奶油手账', tag: 'B', desc: '宋体标题、虚线勾选、胶带便签，暖纸上的手账手感' },
  { key: 'candy', name: '糖果果冻', tag: 'C', desc: '薄荷、蜜桃、苏打、玫瑰四色果冻待办，薄荷苏打渐变底栏，清爽元气' },
  { key: 'glass', name: '液态玻璃', tag: 'D', desc: '磨砂玻璃浮在彩霞上，控件是悬浮小胶囊，质感最足' },
]

function AppearanceSettings() {
  const { work, updateWorkSettings } = useTodo()
  const current = work.settings.theme

  return (
    <section className="settings-panel" aria-label="界面风格">
      <div className="settings-panel-head">
        <strong>界面风格</strong>
        <span>点一下立刻生效，首页、账本、周报、设置和桌面卡片会一起换</span>
      </div>

      <div className="theme-list" role="radiogroup" aria-label="界面风格">
        {THEME_OPTIONS.map((option) => {
          const active = current === option.key
          return (
            <button
              key={option.key}
              type="button"
              role="radio"
              aria-checked={active}
              className={active ? 'theme-card is-active' : 'theme-card'}
              onClick={() => updateWorkSettings({ theme: option.key })}
            >
              <span className={`theme-thumb tp-${option.key}`} aria-hidden="true">
                <span className="tp-win">
                  <span className="tp-row">
                    <i />
                    <b />
                  </span>
                  <span className="tp-task">
                    <i />
                    <em />
                  </span>
                  <span className="tp-task tp-task--short">
                    <i />
                    <em />
                  </span>
                  <span className="tp-strip" />
                  <span className="tp-tabs">
                    <i />
                    <i />
                    <i />
                  </span>
                </span>
              </span>
              <span className="theme-meta">
                <strong>
                  {option.name}
                  <em>{option.tag}</em>
                </strong>
                <span>{option.desc}</span>
              </span>
              <span className="theme-check" aria-hidden="true">
                {active ? '✓' : ''}
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

function BasicSettings() {
  const {
    autoLaunchEnabled,
    featureSettings,
    handleAutoLaunchChange,
    handleFeatureSettingChange,
    work,
    updateWorkSettings,
    profile,
    updateProfile,
  } = useTodo()

  const fileInputRef = useRef<HTMLInputElement>(null)
  const [avatarError, setAvatarError] = useState('')

  async function handleAvatarChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    try {
      updateProfile({ avatar: await readAvatarFile(file) })
      setAvatarError('')
    } catch (error) {
      setAvatarError(error instanceof Error ? error.message : '这张图用不了，换一张试试')
    }
  }

  return (
    <>
      <section className="settings-panel" aria-label="我的">
        <div className="settings-panel-head">
          <strong>我的</strong>
          <span>头像和昵称会显示在桌面卡片上，换人用也不用改代码</span>
        </div>

        <div className="profile-row">
          <button
            type="button"
            className={profile.avatar ? 'profile-avatar has-image' : 'profile-avatar'}
            aria-label="更换头像"
            onClick={() => fileInputRef.current?.click()}
          >
            {profile.avatar ? (
              <img src={profile.avatar} alt="" />
            ) : (
              <span>{getInitial(profile.name) || '我'}</span>
            )}
          </button>

          <div className="profile-fields">
            <label className="profile-name">
              <span>昵称</span>
              <input
                type="text"
                value={profile.name}
                maxLength={24}
                placeholder="留空就显示「我」"
                onChange={(event) => updateProfile({ name: event.target.value })}
              />
            </label>
            {profile.name || profile.avatar ? (
              <button
                type="button"
                className="profile-clear"
                onClick={() => updateProfile({ name: '', avatar: '' })}
              >
                清除头像和昵称
              </button>
            ) : (
              <p className="profile-hint">点头像可以换一张，会裁成方形小图存在本机</p>
            )}
            {avatarError && <p className="profile-hint is-error">{avatarError}</p>}
          </div>
        </div>

        <input
          ref={fileInputRef}
          className="profile-file"
          type="file"
          accept="image/*"
          onChange={(event) => void handleAvatarChange(event)}
        />
      </section>

      <section className="settings-panel" aria-label="工时与工资">
        <div className="settings-panel-head">
          <strong>工时与工资</strong>
          <span>影响今日收益、加班时长和摸鱼统计</span>
        </div>

        <div className="settings-sync-grid">
          <label>
            <span>月薪（元）</span>
            <NumberField
              value={work.settings.monthlySalary}
              min={0}
              onCommit={(value) => updateWorkSettings({ monthlySalary: value })}
            />
          </label>
          <label>
            <span>上班时间</span>
            <input
              type="time"
              value={work.settings.workStart}
              onChange={(event) => updateWorkSettings({ workStart: event.target.value })}
            />
          </label>
          <label>
            <span>下班时间</span>
            <input
              type="time"
              value={work.settings.workEnd}
              onChange={(event) => updateWorkSettings({ workEnd: event.target.value })}
            />
          </label>
          <label>
            <span>加班起算</span>
            <input
              type="time"
              value={work.settings.overtimeStart}
              onChange={(event) => updateWorkSettings({ overtimeStart: event.target.value })}
            />
          </label>
          <label>
            <span>午休时长</span>
            <NumberField
              value={work.settings.lunchMinutes}
              min={0}
              max={240}
              suffix="分钟"
              onCommit={(value) => updateWorkSettings({ lunchMinutes: value })}
            />
          </label>
          <label>
            <span>午休结束</span>
            <input
              type="time"
              value={work.settings.lunchEnd}
              onChange={(event) => updateWorkSettings({ lunchEnd: event.target.value })}
            />
          </label>
          <label>
            <span>默认私事时长</span>
            <NumberField
              value={work.settings.defaultTaskFishMinutes}
              min={1}
              max={480}
              suffix="分钟"
              onCommit={(value) => updateWorkSettings({ defaultTaskFishMinutes: value })}
            />
          </label>
        </div>

        <p className="settings-note">
          平时不用打卡下班，到下班时间自动算满；只有真加班了，过了加班起算时间再点「记加班」，超出下班时间的那段才记进去。
          <br />
          勾完成时选一下这件事花了多久，按真实耗时累加成摸鱼时长；没选过的按这里的默认{' '}
          {work.settings.defaultTaskFishMinutes}分钟算。
        </p>

        <div className="settings-row">
          <div>
            <strong>扣除午休</strong>
            <span>过了午休结束时间才扣，早退不会倒扣</span>
          </div>
          <label className="switch">
            <input
              type="checkbox"
              checked={work.settings.lunchEnabled}
              onChange={(event) => updateWorkSettings({ lunchEnabled: event.target.checked })}
            />
            <span />
          </label>
        </div>
      </section>

      <section className="settings-panel" aria-label="功能与启动">
        <div className="settings-panel-head">
          <strong>功能与启动</strong>
          <span>按需开关各项功能</span>
        </div>

        <div className="settings-row">
          <div>
            <strong>日历功能</strong>
            <span>开启后可从顶部进入日历并按日期查看任务</span>
          </div>
          <label className="switch">
            <input
              type="checkbox"
              checked={featureSettings.calendarEnabled}
              onChange={(event) =>
                handleFeatureSettingChange('calendarEnabled', event.target.checked)
              }
            />
            <span />
          </label>
        </div>

        <div className="settings-row">
          <div>
            <strong>日记功能</strong>
            <span>开启后可为日期记录日记并查看日记列表</span>
          </div>
          <label className="switch">
            <input
              type="checkbox"
              checked={featureSettings.diaryEnabled}
              onChange={(event) => handleFeatureSettingChange('diaryEnabled', event.target.checked)}
            />
            <span />
          </label>
        </div>

        <div className="settings-row">
          <div>
            <strong>开机自启动</strong>
            <span>打开电脑后自动启动 Daily</span>
          </div>
          <label className="switch">
            <input
              type="checkbox"
              checked={autoLaunchEnabled}
              onChange={(event) => handleAutoLaunchChange(event.target.checked)}
            />
            <span />
          </label>
        </div>

        <div className="settings-row">
          <div>
            <strong>桌面卡片</strong>
            <span>桌面上显示倒计时，可以拖到任意一屏</span>
          </div>
          <label className="switch">
            <input
              type="checkbox"
              checked={work.settings.widgetEnabled}
              onChange={(event) => updateWorkSettings({ widgetEnabled: event.target.checked })}
            />
            <span />
          </label>
        </div>

        <div className="settings-row">
          <div>
            <strong>卡片浮在最上层</strong>
            <span>默认关闭，卡片沉在桌面层，会被办公窗口盖住</span>
          </div>
          <label className="switch">
            <input
              type="checkbox"
              checked={work.settings.widgetAlwaysOnTop}
              onChange={(event) =>
                updateWorkSettings({ widgetAlwaysOnTop: event.target.checked })
              }
            />
            <span />
          </label>
        </div>
      </section>
    </>
  )
}

function BackupSettings() {
  const { exportBackup, importBackup, backupStatus } = useTodo()

  return (
    <section className="settings-backup-panel" aria-label="数据备份">
      <div>
        <strong>数据备份</strong>
        <span>导出或恢复全部任务、重复规则、功能设置和日记</span>
      </div>
      <div className="settings-backup-actions">
        <button type="button" onClick={() => void exportBackup()}>
          导出备份
        </button>
        <button type="button" className="secondary" onClick={() => void importBackup()}>
          导入备份
        </button>
      </div>
      <p className={`settings-backup-status ${backupStatus.state}`}>{backupStatus.message}</p>
    </section>
  )
}

function GithubSettings() {
  const { githubSyncSettings, githubSyncStatus, handleGitHubSyncSettingChange, syncGitHubNow } =
    useTodo()

  return (
    <section className="settings-sync-panel" aria-label="GitHub 同步">
      <div className="settings-sync-header">
        <div>
          <strong>GitHub 同步</strong>
          <span>把任务和日记同步到私有仓库，手机和桌面共用同一份数据</span>
        </div>
        <label className="switch">
          <input
            type="checkbox"
            checked={githubSyncSettings.enabled}
            onChange={(event) =>
              handleGitHubSyncSettingChange('enabled', event.target.checked)
            }
          />
          <span />
        </label>
      </div>

      <div className="settings-sync-header settings-sync-header--sub">
        <div>
          <strong>自动同步</strong>
          <span>关闭时只保存本机，打开 VPN 后可手动点立即同步</span>
        </div>
        <label className="switch">
          <input
            type="checkbox"
            checked={githubSyncSettings.autoSyncEnabled}
            onChange={(event) =>
              handleGitHubSyncSettingChange('autoSyncEnabled', event.target.checked)
            }
          />
          <span />
        </label>
      </div>

      <div className="settings-sync-grid">
        <label>
          <span>Owner</span>
          <input
            type="text"
            value={githubSyncSettings.owner}
            placeholder="你的 GitHub 用户名"
            onChange={(event) => handleGitHubSyncSettingChange('owner', event.target.value)}
          />
        </label>
        <label>
          <span>Repo</span>
          <input
            type="text"
            value={githubSyncSettings.repo}
            placeholder="daily-data"
            onChange={(event) => handleGitHubSyncSettingChange('repo', event.target.value)}
          />
        </label>
        <label>
          <span>Branch</span>
          <input
            type="text"
            value={githubSyncSettings.branch}
            placeholder="main"
            onChange={(event) => handleGitHubSyncSettingChange('branch', event.target.value)}
          />
        </label>
        <label>
          <span>Path</span>
          <input
            type="text"
            value={githubSyncSettings.basePath}
            placeholder="daily-data"
            onChange={(event) => handleGitHubSyncSettingChange('basePath', event.target.value)}
          />
        </label>
        <label className="settings-sync-token">
          <span>Token</span>
          <input
            type="password"
            value={githubSyncSettings.token}
            placeholder="fine-grained token"
            onChange={(event) => handleGitHubSyncSettingChange('token', event.target.value)}
          />
        </label>
      </div>

      <div className="settings-sync-actions">
        <button
          type="button"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => void syncGitHubNow()}
        >
          立即同步
        </button>
        <p className={`settings-sync-status ${githubSyncStatus.state}`}>
          {githubSyncStatus.message}
          {githubSyncStatus.lastSyncedAt
            ? ` · ${new Date(githubSyncStatus.lastSyncedAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })}`
            : ''}
        </p>
      </div>
    </section>
  )
}

function WeeklySettings() {
  const [aiKeyStatus, setAiKeyStatus] = useState<AiKeyStatus>({ configured: false, tail: '' })
  const [aiKeyDraft, setAiKeyDraft] = useState('')
  const [aiKeyNotice, setAiKeyNotice] = useState('')
  const [aiKeyError, setAiKeyError] = useState('')

  const [schedule, setSchedule] = useState<WeeklySchedule>(EMPTY_WEEKLY_SCHEDULE)
  const [scheduleDraft, setScheduleDraft] = useState<WeeklySchedule>(EMPTY_WEEKLY_SCHEDULE)
  const [scheduleNotice, setScheduleNotice] = useState('')

  const [config, setConfig] = useState<WeeklyConfigFile | null>(null)
  const [configDraft, setConfigDraft] = useState('')
  const [editingConfig, setEditingConfig] = useState(false)
  const [configError, setConfigError] = useState('')
  const [configNotice, setConfigNotice] = useState('')

  const [prompt, setPrompt] = useState<WeeklyPromptFile | null>(null)
  const [promptDraft, setPromptDraft] = useState('')
  const [editingPrompt, setEditingPrompt] = useState(false)
  const [promptError, setPromptError] = useState('')
  const [promptNotice, setPromptNotice] = useState('')

  const refreshConfig = useCallback(async () => {
    const file = await loadWeeklyConfig()
    setConfig(file)
    setConfigDraft(file.content)
  }, [])

  const refreshPrompt = useCallback(async () => {
    const file = await loadWeeklyPrompt()
    setPrompt(file)
    setPromptDraft(file.content)
  }, [])

  useEffect(() => {
    void getAiKeyStatus().then(setAiKeyStatus)
    void getWeeklySchedule().then((value) => {
      setSchedule(value)
      setScheduleDraft(value)
    })
    void refreshConfig()
    void refreshPrompt()
  }, [refreshConfig, refreshPrompt])

  async function handleSaveAiKey() {
    const key = aiKeyDraft.trim()
    if (!key) return
    const result = await saveAiKey(key)
    if (!result.ok) {
      setAiKeyError(result.error || '保存失败')
      setAiKeyNotice('')
      return
    }
    setAiKeyStatus({ configured: result.configured, tail: result.tail })
    setAiKeyDraft('')
    setAiKeyError('')
    setAiKeyNotice('已保存，生成周报时会自动使用')
  }

  async function handleClearAiKey() {
    if (!window.confirm('清除本机保存的周报 AI Key？')) return
    const status = await clearAiKey()
    setAiKeyStatus(status)
    setAiKeyError(status.error || '')
    setAiKeyNotice(status.configured ? '本机 Key 已清除，但环境变量里仍有 Key' : '已清除')
  }

  async function handleSaveSchedule() {
    const saved = await saveWeeklySchedule(scheduleDraft)
    setSchedule(saved)
    setScheduleDraft(saved)
    setScheduleNotice(
      saved.enabled
        ? `已开启：每${WEEKDAYS[saved.weekday]} ${pad2(saved.hour)}:${pad2(saved.minute)} 自动生成`
        : '已关闭自动定时',
    )
  }

  async function handleSaveConfig() {
    setConfigError('')
    setConfigNotice('')
    const result = await saveWeeklyConfig(configDraft)
    if (!result.ok) {
      setConfigError(result.error || '保存配置失败')
      return
    }
    await refreshConfig()
    setEditingConfig(false)
    setConfigNotice('已保存，下次生成周报时生效')
  }

  async function handleResetConfig() {
    if (!window.confirm('恢复为默认采集项目？当前自定义配置会被覆盖。')) return
    setConfigError('')
    setConfigNotice('')
    await resetWeeklyConfig()
    await refreshConfig()
    setEditingConfig(false)
    setConfigNotice('已恢复默认配置')
  }

  async function handleSavePrompt() {
    setPromptError('')
    setPromptNotice('')
    const result = await saveWeeklyPrompt(promptDraft)
    if (!result.ok) {
      setPromptError(result.error || '保存提示词失败')
      return
    }
    await refreshPrompt()
    setEditingPrompt(false)
    setPromptNotice('已保存，下次生成周报时生效')
  }

  async function handleResetPrompt() {
    if (!window.confirm('恢复为默认 AI 提示词？当前的自定义内容会被覆盖。')) return
    setPromptError('')
    setPromptNotice('')
    await resetWeeklyPrompt()
    await refreshPrompt()
    setEditingPrompt(false)
    setPromptNotice('已恢复默认提示词')
  }

  return (
    <>
      <section className="settings-aikey-panel" aria-label="周报 AI Key">
        <div className="settings-aikey-head">
          <div>
            <strong>周报 AI Key</strong>
            <span>周报的 AI 总结用 WorkBuddy Code CN 生成，填一次即可</span>
          </div>
          <span className={aiKeyStatus.configured ? 'aikey-badge ready' : 'aikey-badge'}>
            {aiKeyStatus.configured ? `已设置 ${aiKeyStatus.tail}` : '未设置'}
          </span>
        </div>

        <div className="settings-aikey-row">
          <input
            type="password"
            value={aiKeyDraft}
            placeholder={aiKeyStatus.configured ? '粘贴新的 Key 以替换' : '粘贴 CODEBUDDY_API_KEY'}
            spellCheck={false}
            autoComplete="off"
            onChange={(event) => {
              setAiKeyDraft(event.target.value)
              setAiKeyNotice('')
              setAiKeyError('')
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void handleSaveAiKey()
            }}
          />
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => void handleSaveAiKey()}
            disabled={!aiKeyDraft.trim()}
          >
            保存
          </button>
          {aiKeyStatus.configured && (
            <button
              type="button"
              className="ghost"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => void handleClearAiKey()}
            >
              清除
            </button>
          )}
        </div>

        <p className="settings-aikey-help">
          <button
            type="button"
            className="link"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() =>
              void window.dailyDesktop?.openUrl('https://copilot.tencent.com/profile/')
            }
          >
            获取 API Key
          </button>
          <span> · 只保存在本机，不会同步到 GitHub</span>
        </p>
        {aiKeyNotice && <p className="settings-sync-status success">{aiKeyNotice}</p>}
        {aiKeyError && <p className="error-message">{aiKeyError}</p>}
      </section>

      <section className="week-schedule" aria-label="周报自动定时">
        <div className="week-schedule-head">
          <span>自动每周生成</span>
          <label className="switch">
            <input
              type="checkbox"
              checked={scheduleDraft.enabled}
              onChange={(event) => {
                setScheduleDraft((current) => ({ ...current, enabled: event.target.checked }))
                setScheduleNotice('')
              }}
            />
            <span />
          </label>
        </div>
        <div className="week-schedule-fields">
          <label>
            <span>星期</span>
            <select
              value={scheduleDraft.weekday}
              onChange={(event) =>
                setScheduleDraft((current) => ({
                  ...current,
                  weekday: Number(event.target.value),
                }))
              }
            >
              {WEEKDAYS.map((name, index) => (
                <option key={index} value={index}>
                  周{name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>时间</span>
            <input
              type="time"
              value={`${pad2(scheduleDraft.hour)}:${pad2(scheduleDraft.minute)}`}
              onChange={(event) => {
                const [hour, minute] = event.target.value.split(':').map(Number)
                if (!Number.isFinite(hour) || !Number.isFinite(minute)) return
                setScheduleDraft((current) => ({ ...current, hour, minute }))
              }}
            />
          </label>
          <button
            type="button"
            className="primary"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => void handleSaveSchedule()}
          >
            保存
          </button>
        </div>
        <p className="week-schedule-help">
          {scheduleNotice ||
            (schedule.enabled
              ? `当前：每${WEEKDAYS[schedule.weekday]} ${pad2(schedule.hour)}:${pad2(schedule.minute)} 自动生成${
                  schedule.lastRunKey ? ` · 上次 ${schedule.lastRunKey}` : ''
                }`
              : '开启后 Daily 运行时会按设定时间自动生成，每周只跑一次。')}
        </p>
      </section>

      <section className="card week-config" aria-label="采集项目配置">
        <div className="settings-subhead">
          <strong>采集项目配置</strong>
          <span>添加或修改要采集 commit 的项目</span>
        </div>
        <p className="week-config-path">
          <code>{config?.path || ''}</code>
        </p>
        <p className="week-config-hint">
          在 authors 填自己的邮箱/姓名，projects 按「项目名: 路径」添加仓库，reportDir 指定周报输出目录。
        </p>
        <div className="week-config-actions">
          <button
            type="button"
            onClick={() => {
              if (config?.path) void window.dailyDesktop?.openPath(config.path)
            }}
          >
            打开配置文件
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingConfig((open) => !open)
              setConfigError('')
              setConfigNotice('')
              if (!editingConfig) setConfigDraft(config?.content || '')
            }}
          >
            {editingConfig ? '收起编辑' : '在应用内编辑'}
          </button>
          <button type="button" className="ghost" onClick={() => void handleResetConfig()}>
            恢复默认
          </button>
        </div>
        {configNotice && <p className="week-config-notice">{configNotice}</p>}
        {configError && <p className="error-message">{configError}</p>}
        {config?.error && <p className="error-message">{config.error}</p>}
        {editingConfig && (
          <div className="week-config-editor">
            <textarea
              value={configDraft}
              onChange={(event) => setConfigDraft(event.target.value)}
              spellCheck={false}
              rows={12}
            />
            <div className="week-config-actions">
              <button type="button" className="primary" onClick={() => void handleSaveConfig()}>
                保存配置
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingConfig(false)
                  setConfigDraft(config?.content || '')
                  setConfigError('')
                }}
              >
                取消
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="card week-config" aria-label="AI 提示词">
        <div className="settings-subhead">
          <strong>AI 提示词</strong>
          <span>按团队要求调整周报写作风格与输出格式</span>
        </div>
        <p className="week-config-path">
          <code>{prompt?.path || ''}</code>
        </p>
        <p className="week-config-hint">
          可修改写作要求与输出格式。{'{{PROJECTS}}'}、{'{{SINCE}}'}、{'{{UNTIL}}'}、{'{{COMMITS}}'}{' '}
          会自动替换为项目对照表、日期和 commit
          记录；commit 的 feat、fix、refactor 等前缀会标成 [change type]，默认提示词按类型决定措辞（如 fix
          → 「修复了 xxx」）。周报页展示需保留「N、项目名：内容」的每行格式。
        </p>
        <div className="week-config-actions">
          <button
            type="button"
            onClick={() => {
              if (prompt?.path) void window.dailyDesktop?.openPath(prompt.path)
            }}
          >
            打开提示词文件
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingPrompt((open) => !open)
              setPromptError('')
              setPromptNotice('')
              if (!editingPrompt) setPromptDraft(prompt?.content || '')
            }}
          >
            {editingPrompt ? '收起编辑' : '在应用内编辑'}
          </button>
          <button type="button" className="ghost" onClick={() => void handleResetPrompt()}>
            恢复默认
          </button>
        </div>
        {promptNotice && <p className="week-config-notice">{promptNotice}</p>}
        {promptError && <p className="error-message">{promptError}</p>}
        {prompt?.error && <p className="error-message">{prompt.error}</p>}
        {editingPrompt && (
          <div className="week-config-editor">
            <textarea
              value={promptDraft}
              onChange={(event) => setPromptDraft(event.target.value)}
              spellCheck={false}
              rows={14}
            />
            <div className="week-config-actions">
              <button type="button" className="primary" onClick={() => void handleSavePrompt()}>
                保存提示词
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingPrompt(false)
                  setPromptDraft(prompt?.content || '')
                  setPromptError('')
                }}
              >
                取消
              </button>
            </div>
          </div>
        )}
      </section>
    </>
  )
}

function CompSettings() {
  const { work, updateWorkSettings, goToComp } = useTodo()

  return (
    <section className="settings-panel" aria-label="调休设置">
      <div className="settings-panel-head">
        <strong>调休有效期</strong>
        <span>影响加班记录里每张调休券的过期时间</span>
      </div>

      <div className="settings-sync-grid">
        <label>
          <span>有效期</span>
          <NumberField
            value={work.settings.compValidDays}
            min={1}
            max={3650}
            suffix="天"
            onCommit={(value) => updateWorkSettings({ compValidDays: value })}
          />
        </label>
      </div>

      <p className="settings-note">
        加班超过下班时间的部分会记成调休券，从加班当天起算，超过这里的天数会标记为已过期；使用与恢复可在「调休明细」里操作。
      </p>

      <div className="settings-row">
        <div>
          <strong>调休明细</strong>
          <span>查看未使用、已使用和已过期的加班记录</span>
        </div>
        <button type="button" onClick={goToComp}>
          查看 ›
        </button>
      </div>
    </section>
  )
}

export function SettingsPage() {
  const { settingsSection, setSettingsSection, error } = useTodo()
  const current = MENU.find((item) => item.key === settingsSection)

  if (!current) {
    return (
      <>
        <p className="settings-intro">选一项进入设置</p>
        <div className="settings-menu">
          {MENU.map((item) => (
            <button
              key={item.key}
              type="button"
              className="settings-menu-item"
              onClick={() => setSettingsSection(item.key)}
            >
              <div>
                <strong>{item.title}</strong>
                <span>{item.subtitle}</span>
              </div>
              <span className="settings-menu-arrow" aria-hidden="true">
                ›
              </span>
            </button>
          ))}
        </div>
        {error && <p className="error-message">{error}</p>}
      </>
    )
  }

  return (
    <>
      <div className="settings-subpage-title">
        <strong>{current.title}</strong>
        <span>{current.subtitle}</span>
      </div>

      {settingsSection === 'basic' && <BasicSettings />}
      {settingsSection === 'appearance' && <AppearanceSettings />}
      {settingsSection === 'backup' && <BackupSettings />}
      {settingsSection === 'github' && <GithubSettings />}
      {settingsSection === 'weekly' && <WeeklySettings />}
      {settingsSection === 'comp' && <CompSettings />}

      {error && <p className="error-message">{error}</p>}
    </>
  )
}
