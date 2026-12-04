import { useEffect, useRef, useState } from 'react'
import { getInitial, readAvatarFile } from '../lib/profile'
import { useTodo } from '../context/TodoContext'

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

export function SettingsPage() {
  const {
    autoLaunchEnabled,
    featureSettings,
    githubSyncSettings,
    githubSyncStatus,
    backupStatus,
    handleAutoLaunchChange,
    handleFeatureSettingChange,
    handleGitHubSyncSettingChange,
    exportBackup,
    importBackup,
    syncGitHubNow,
    error,
    work,
    updateWorkSettings,
    profile,
    updateProfile,
  } = useTodo()

  const fileInputRef = useRef<HTMLInputElement>(null)
  const [avatarError, setAvatarError] = useState('')

  async function handleAvatarChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''

    if (!file) {
      return
    }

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
          <span>影响今日收益、加班时长和调休有效期</span>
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
            <span>调休有效期</span>
            <NumberField
              value={work.settings.compValidDays}
              min={1}
              max={3650}
              suffix="天"
              onCommit={(value) => updateWorkSettings({ compValidDays: value })}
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

      <section className="settings-row" aria-label="功能配置">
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
      </section>

      <section className="settings-row" aria-label="日记配置">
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
      </section>

      <section className="settings-row" aria-label="Settings">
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
      </section>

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
        <p className={`settings-backup-status ${backupStatus.state}`}>
          {backupStatus.message}
        </p>
      </section>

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

      {error && <p className="error-message">{error}</p>}
    </>
  )
}
